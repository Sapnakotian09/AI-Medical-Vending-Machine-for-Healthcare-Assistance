import pytest
from fastapi.testclient import TestClient
import os
import sqlite3
import json

from app.main import app
from app.database.connection import DB_PATH, get_db_connection
from app.database.seed import seed_db

client = TestClient(app)

@pytest.fixture(autouse=True)
def setup_test_db():
    # Make sure we start with a freshly seeded database for testing
    if os.path.exists(DB_PATH):
        try:
            os.remove(DB_PATH)
        except Exception:
            # If locked, clear tables manually
            conn = get_db_connection()
            try:
                conn.execute("DROP TABLE IF EXISTS products")
                conn.execute("DROP TABLE IF EXISTS doctor_requests")
                conn.execute("DROP TABLE IF EXISTS doctor_prescriptions")
                conn.execute("DROP TABLE IF EXISTS transactions")
                conn.execute("DROP TABLE IF EXISTS users")
                conn.execute("DROP TABLE IF EXISTS doctors")
                conn.execute("DROP TABLE IF EXISTS doctor_availability")
                conn.execute("DROP TABLE IF EXISTS consultations")
                conn.execute("DROP TABLE IF EXISTS prescriptions")
                conn.execute("DROP TABLE IF EXISTS prescription_items")
                conn.execute("DROP TABLE IF EXISTS chat_messages")
                conn.execute("DROP TABLE IF EXISTS payments")
                conn.execute("DROP TABLE IF EXISTS audit_logs")
                conn.commit()
            except Exception:
                pass
            finally:
                conn.close()
    seed_db()
    yield

def test_health_check():
    response = client.get("/api/health")
    assert response.status_code == 200
    data = response.json()
    assert data["status"] == "HEALTHY"
    assert "hardware" in data
    assert "sensors" in data

def test_chatbot_symptoms():
    # Test fever keyword
    response = client.post("/api/chat", json={"message": "I have a high fever", "language": "en"})
    assert response.status_code == 200
    data = response.json()
    assert "fever" in data["response"].lower() or "diagnose" in data["response"].lower()
    assert data["detected_symptom"] == "fever"
    assert data["requires_doctor"] is True

    # Test Kannada symptoms
    response = client.post("/api/chat", json={"message": "ಜ್ವರ ಇದೆ", "language": "kn"})
    assert response.status_code == 200
    data = response.json()
    assert data["detected_symptom"] == "fever"

def test_get_products():
    response = client.get("/api/products")
    assert response.status_code == 200
    products = response.json()
    assert len(products) > 0
    assert products[0]["slot_id"] == "A01"

def test_full_workflow():
    # 1. Create Doctor Request
    req_data = {
        "patient_id": "PAT-TEST-123",
        "language": "en",
        "symptoms": "Severe headache and cold",
        "chat_history": [
            {"sender": "user", "text": "I have a headache"},
            {"sender": "assistant", "text": "I will connect you to a doctor"}
        ]
    }
    response = client.post("/api/doctor/request", json=req_data)
    assert response.status_code == 200
    data = response.json()
    assert data["success"] is True
    request_id = data["request_id"]
    
    # 2. Get Doctor Requests
    response = client.get("/api/doctor/requests")
    assert response.status_code == 200
    requests = response.json()
    assert any(r["id"] == request_id for r in requests)

    # 3. Doctor Submits Prescription
    presc_data = {
        "request_id": request_id,
        "doctor_name": "Dr. Test Doctor",
        "doctor_id": "doc-999",
        "diagnosis": "Tension Headache",
        "medicine_name": "Paracetamol 500mg",
        "dosage": "1 tablet",
        "duration": "3 days",
        "instructions": "Take after meals"
    }
    response = client.post("/api/doctor/prescription", json=presc_data)
    assert response.status_code == 200
    p_data = response.json()
    assert p_data["success"] is True
    order_id = p_data["order_id"]
    slot_id = p_data["slot_id"]
    assert slot_id == "A01" # Matches Paracetamol

    # 4. Explain Prescription (AI Explainer)
    response = client.post(
        f"/api/chat/explain?medicine_name={presc_data['medicine_name']}&instructions={presc_data['instructions']}&dosage={presc_data['dosage']}&duration={presc_data['duration']}&language=en"
    )
    assert response.status_code == 200
    explain_data = response.json()
    assert "Paracetamol" in explain_data["explanation"]

    # 5. Simulate Payment Success
    pay_data = {
        "order_id": order_id,
        "amount": p_data["price"],
        "status": "SUCCESS"
    }
    response = client.post("/api/payment/simulate", json=pay_data)
    assert response.status_code == 200
    assert response.json()["payment_status"] == "SUCCESS"

    # Get Initial Stock of A01
    conn = get_db_connection()
    initial_stock = conn.execute("SELECT stock FROM products WHERE slot_id = 'A01'").fetchone()["stock"]
    conn.close()

    # 6. Trigger Dispensing
    disp_data = {
        "order_id": order_id,
        "slot_id": slot_id
    }
    response = client.post("/api/dispense", json=disp_data)
    assert response.status_code == 200
    disp_res = response.json()
    assert disp_res["success"] is True
    assert disp_res["new_stock"] == initial_stock - 1

def test_out_of_stock_handling():
    # Force out of stock for slot A05
    conn = get_db_connection()
    conn.execute("UPDATE products SET stock = 0, status = 'OUT_OF_STOCK' WHERE slot_id = 'A05'")
    conn.commit()
    conn.close()

    # Create request
    req_data = {
        "patient_id": "PAT-TEST-456",
        "language": "en",
        "symptoms": "Bandage needed",
        "chat_history": []
    }
    response = client.post("/api/doctor/request", json=req_data)
    req_id = response.json()["request_id"]

    # Prescribe A05 medicine (First Aid Bandage Kit)
    presc_data = {
        "request_id": req_id,
        "doctor_name": "Dr. Test Doctor",
        "doctor_id": "doc-999",
        "diagnosis": "Minor cut",
        "medicine_name": "First Aid Bandage Kit",
        "dosage": "1 kit",
        "duration": "1 day",
        "instructions": "Apply to wound"
    }
    response = client.post("/api/doctor/prescription", json=presc_data)
    p_data = response.json()
    order_id = p_data["order_id"]
    slot_id = p_data["slot_id"]
    assert slot_id == "A05"

    # Simulate Payment Success
    client.post("/api/payment/simulate", json={
        "order_id": order_id,
        "amount": p_data["price"],
        "status": "SUCCESS"
    })

    # Dispense (should fail due to out-of-stock)
    response = client.post("/api/dispense", json={
        "order_id": order_id,
        "slot_id": slot_id
    })
    assert response.status_code == 400
    assert "out of stock" in response.json()["detail"]

def test_doctor_login_and_availability():
    # 1. Login fails with invalid password
    res = client.post("/api/doctor/login", json={"username": "steve", "password": "wrongpassword"})
    assert res.status_code == 401
    
    # 2. Login succeeds with correct credentials
    res = client.post("/api/doctor/login", json={"username": "steve", "password": "steve123"})
    assert res.status_code == 200
    data = res.json()
    assert data["success"] is True
    assert data["doctor"]["online_status"] == "ONLINE"
    assert data["doctor"]["availability_status"] == "AVAILABLE"
    
    # 3. Change status via API
    status_data = {
        "doctor_id": "steve",
        "online_status": "ONLINE",
        "availability_status": "BUSY"
    }
    res = client.post("/api/doctors/status", json=status_data)
    assert res.status_code == 200
    
    # Check updated status
    conn = get_db_connection()
    doc = conn.execute("SELECT availability_status FROM doctors WHERE doctor_id = 'steve'").fetchone()
    assert doc["availability_status"] == "BUSY"
    conn.close()

def test_consultation_request_and_assignment():
    # 1. Seed doctor steve as ONLINE & AVAILABLE
    client.post("/api/doctor/login", json={"username": "steve", "password": "steve123"})
    
    # 2. Patient requests consultation
    req_data = {
        "patient_id": "PAT-TEST-777",
        "symptoms": "High fever and cold",
        "language": "kn"
      }
    res = client.post("/api/consultations/request", json=req_data)
    assert res.status_code == 200
    data = res.json()
    assert data["success"] is True
    assert data["status"] == "DOCTOR_ASSIGNED"
    assert data["doctor_id"] == "steve"
    
    # 3. Doctor steve availability status should now be BUSY
    conn = get_db_connection()
    doc = conn.execute("SELECT availability_status FROM doctors WHERE doctor_id = 'steve'").fetchone()
    assert doc["availability_status"] == "BUSY"
    conn.close()

    # 4. Another patient requests consultation -> should match jane (since jane is also online by default)
    res2 = client.post("/api/consultations/request", json={"patient_id": "PAT-TEST-888", "symptoms": "Head pain", "language": "en"})
    assert res2.status_code == 200
    assert res2.json()["status"] == "DOCTOR_ASSIGNED"
    assert res2.json()["doctor_id"] == "jane"

    # 5. Third patient requests consultation -> should remain SEARCHING (no available doctor left)
    res3 = client.post("/api/consultations/request", json={"patient_id": "PAT-TEST-8888", "symptoms": "Body pain", "language": "en"})
    assert res3.status_code == 200
    assert res3.json()["status"] == "SEARCHING"

def test_secure_payment_creation_and_verification_and_dispense():
    # 1. Login doctor and request consultation
    client.post("/api/doctor/login", json={"username": "steve", "password": "steve123"})
    req_res = client.post("/api/consultations/request", json={"patient_id": "PAT-TEST-999", "symptoms": "Sore throat", "language": "en"})
    consult_id = req_res.json()["consultation_id"]
    
    # 2. Submit structured prescription
    presc_data = {
        "consultation_id": consult_id,
        "doctor_id": "steve",
        "patient_id": "PAT-TEST-999",
        "medicine_name": "Paracetamol 500mg",
        "dosage": "1 tablet",
        "frequency": "Twice daily",
        "duration": "5 days",
        "instructions": "Take with water"
    }
    res = client.post("/api/prescriptions", json=presc_data)
    assert res.status_code == 200
    p_data = res.json()
    order_id = p_data["order_id"]
    slot_id = p_data["slot_id"]
    
    # 3. Initiate payment
    pay_res = client.post("/api/payments/create", json={"order_id": order_id, "amount": p_data["price"], "product_name": "Paracetamol 500mg", "prescription_id": p_data["prescription_id"]})
    assert pay_res.status_code == 200
    
    # 4. Attempt to dispense BEFORE payment verification -> should fail with 400 (Check 5 fails)
    disp_res = client.post("/api/dispense", json={"order_id": order_id, "slot_id": slot_id})
    assert disp_res.status_code == 400
    assert "Payment has not been verified" in disp_res.json()["detail"] or "Check 5 failed" in disp_res.json()["detail"]
    
    # 5. Verify payment server-side
    verify_res = client.post("/api/payments/verify", json={"order_id": order_id, "transaction_reference": "REF-UPI-TEST"})
    assert verify_res.status_code == 200
    assert verify_res.json()["payment_status"] == "SUCCESS"
    
    # 6. Attempt to dispense AFTER payment verification -> should succeed!
    disp_res_after = client.post("/api/dispense", json={"order_id": order_id, "slot_id": slot_id})
    assert disp_res_after.status_code == 200
    assert disp_res_after.json()["success"] is True

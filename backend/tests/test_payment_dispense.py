import pytest
from fastapi.testclient import TestClient
import os
import sqlite3

from app.main import app
from app.database.connection import DB_PATH, get_db_connection, execute_query
from app.database.seed import seed_db
from app.api.endpoints import hardware_service

client = TestClient(app)

@pytest.fixture(autouse=True)
def setup_db():
    # Fresh database seed before each test
    if os.path.exists(DB_PATH):
        try:
            os.remove(DB_PATH)
        except Exception:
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
    hardware_service.simulate_failure = False
    yield
    hardware_service.simulate_failure = False


def helper_create_prescription(patient_id="PAT-TEST-100", medicine_name="Paracetamol 500mg"):
    # 1. Login doctor steve
    client.post("/api/doctor/login", json={"username": "steve", "password": "steve123"})
    
    # 2. Consultation request
    req_res = client.post("/api/consultations/request", json={
        "patient_id": patient_id,
        "symptoms": "Fever and headache",
        "language": "en"
    })
    assert req_res.status_code == 200
    consult_id = req_res.json()["consultation_id"]
    
    # 3. Doctor submits prescription
    presc_data = {
        "consultation_id": consult_id,
        "doctor_id": "steve",
        "patient_id": patient_id,
        "medicine_name": medicine_name,
        "dosage": "1 tablet",
        "frequency": "Twice daily",
        "duration": "3 days",
        "instructions": "Take after meals"
    }
    p_res = client.post("/api/prescriptions", json=presc_data)
    assert p_res.status_code == 200
    return p_res.json()


# ===================================================================
# TEST 1: Full Happy Path
# Doctor gives prescription -> patient accepts -> payment order created
# -> Razorpay test payment succeeds -> backend verifies -> dispense API called
# -> simulator dispenses -> success
# ===================================================================
def test_test1_full_payment_and_dispensing_success():
    presc = helper_create_prescription(patient_id="PAT-101", medicine_name="Paracetamol 500mg")
    presc_id = presc["prescription_id"]
    order_id = presc["order_id"]
    slot_id = presc["slot_id"]

    # 1. Create payment order (Backend calculates amount from products table)
    order_res = client.post("/api/payments/create-order", json={
        "prescription_id": presc_id,
        "order_id": order_id
    })
    assert order_res.status_code == 200
    order_data = order_res.json()
    assert order_data["success"] is True
    assert order_data["amount"] > 0
    assert order_data["razorpay_order_id"] is not None

    rzp_order_id = order_data["razorpay_order_id"]
    rzp_payment_id = "pay_test_12345"
    test_sig = f"sig_test_{order_id}"

    # 2. Check dispense BEFORE payment verification -> MUST BE REJECTED
    pre_dispense = client.post("/api/dispense", json={
        "order_id": order_id,
        "slot_id": slot_id
    })
    assert pre_dispense.status_code == 400
    assert "not been verified" in pre_dispense.json()["detail"]

    # 3. Backend verifies payment
    verify_res = client.post("/api/payments/verify", json={
        "order_id": order_id,
        "razorpay_order_id": rzp_order_id,
        "razorpay_payment_id": rzp_payment_id,
        "razorpay_signature": test_sig
    })
    assert verify_res.status_code == 200
    verify_data = verify_res.json()
    assert verify_data["success"] is True
    assert verify_data["payment_verified"] is True
    assert verify_data["payment_status"] == "SUCCESS"
    assert verify_data["dispensing_status"] == "AUTHORIZED"

    # Get stock before dispense
    conn = get_db_connection()
    stock_before = conn.execute("SELECT stock FROM products WHERE slot_id = ?", (slot_id,)).fetchone()["stock"]
    conn.close()

    # 4. Call dispense API
    dispense_res = client.post("/api/dispense", json={
        "order_id": order_id,
        "slot_id": slot_id
    })
    assert dispense_res.status_code == 200
    disp_data = dispense_res.json()
    assert disp_data["success"] is True
    assert disp_data["dispensing_status"] == "DISPENSED"
    assert disp_data["new_stock"] == stock_before - 1

    # Verify status in database
    status_res = client.get(f"/api/payments/status/{order_id}")
    assert status_res.status_code == 200
    assert status_res.json()["payment_status"] == "SUCCESS"
    assert status_res.json()["dispense_status"] == "DISPENSED"


# ===================================================================
# TEST 2: Payment Cancelled -> No Dispensing
# ===================================================================
def test_test2_payment_cancelled_no_dispense():
    presc = helper_create_prescription(patient_id="PAT-102")
    order_id = presc["order_id"]
    slot_id = presc["slot_id"]

    # Create payment order
    client.post("/api/payments/create-order", json={"order_id": order_id, "prescription_id": presc["prescription_id"]})

    # Patient cancels payment
    cancel_res = client.post("/api/payments/cancel", json={"order_id": order_id})
    assert cancel_res.status_code == 200
    assert cancel_res.json()["payment_status"] == "CANCELLED"
    assert cancel_res.json()["dispensing_status"] == "NOT_AUTHORIZED"

    # Attempt to dispense -> MUST FAIL
    dispense_res = client.post("/api/dispense", json={"order_id": order_id, "slot_id": slot_id})
    assert dispense_res.status_code == 400
    assert "not been verified" in dispense_res.json()["detail"]


# ===================================================================
# TEST 3: Payment Failed -> No Dispensing
# ===================================================================
def test_test3_payment_failed_no_dispense():
    presc = helper_create_prescription(patient_id="PAT-103")
    order_id = presc["order_id"]
    slot_id = presc["slot_id"]

    client.post("/api/payments/create-order", json={"order_id": order_id, "prescription_id": presc["prescription_id"]})

    # Payment simulation marks payment as FAILED
    pay_res = client.post("/api/payment/simulate", json={"order_id": order_id, "amount": 25.0, "status": "FAILED"})
    assert pay_res.status_code == 200
    assert pay_res.json()["payment_status"] == "FAILED"
    assert pay_res.json()["payment_verified"] is False

    # Attempt to dispense -> MUST FAIL
    dispense_res = client.post("/api/dispense", json={"order_id": order_id, "slot_id": slot_id})
    assert dispense_res.status_code == 400
    assert "not been verified" in dispense_res.json()["detail"]


# ===================================================================
# TEST 4: Invalid Payment Signature -> Payment Rejected -> No Dispensing
# ===================================================================
def test_test4_invalid_signature_rejected_no_dispense():
    presc = helper_create_prescription(patient_id="PAT-104")
    order_id = presc["order_id"]
    slot_id = presc["slot_id"]

    order_res = client.post("/api/payments/create-order", json={"order_id": order_id, "prescription_id": presc["prescription_id"]})
    rzp_order_id = order_res.json()["razorpay_order_id"]

    # Provide forged / invalid signature
    verify_res = client.post("/api/payments/verify", json={
        "order_id": order_id,
        "razorpay_order_id": rzp_order_id,
        "razorpay_payment_id": "pay_fake_999",
        "razorpay_signature": "INVALID_SIGNATURE"
    })
    assert verify_res.status_code == 400
    assert "Invalid payment signature" in verify_res.json()["detail"]

    # Dispense must be rejected
    dispense_res = client.post("/api/dispense", json={"order_id": order_id, "slot_id": slot_id})
    assert dispense_res.status_code == 400
    assert "not been verified" in dispense_res.json()["detail"]


# ===================================================================
# TEST 5: Medicine Out of Stock -> Handled Safely -> No Dispensing
# ===================================================================
def test_test5_medicine_out_of_stock_no_dispense():
    # Set slot A01 (Paracetamol) stock to 0
    conn = get_db_connection()
    conn.execute("UPDATE products SET stock = 0, status = 'OUT_OF_STOCK' WHERE slot_id = 'A01'")
    conn.commit()
    conn.close()

    presc = helper_create_prescription(patient_id="PAT-105", medicine_name="Paracetamol 500mg")
    order_id = presc["order_id"]
    slot_id = presc["slot_id"]

    # Creating payment order for out-of-stock product should fail
    order_res = client.post("/api/payments/create-order", json={"order_id": order_id, "prescription_id": presc["prescription_id"]})
    assert order_res.status_code == 400
    assert "out of stock" in order_res.json()["detail"].lower()

    # Even if direct dispense is attempted -> MUST FAIL
    dispense_res = client.post("/api/dispense", json={"order_id": order_id, "slot_id": slot_id})
    assert dispense_res.status_code == 400


# ===================================================================
# TEST 6: Prevent Double Dispensing
# Same order sends dispense request twice -> first dispenses, second rejected
# ===================================================================
def test_test6_prevent_double_dispensing():
    presc = helper_create_prescription(patient_id="PAT-106")
    order_id = presc["order_id"]
    slot_id = presc["slot_id"]

    # Create order & verify payment
    order_res = client.post("/api/payments/create-order", json={"order_id": order_id, "prescription_id": presc["prescription_id"]})
    rzp_order_id = order_res.json()["razorpay_order_id"]

    client.post("/api/payments/verify", json={
        "order_id": order_id,
        "razorpay_order_id": rzp_order_id,
        "razorpay_payment_id": "pay_double_test",
        "razorpay_signature": f"sig_test_{order_id}"
    })

    # FIRST dispense request -> SUCCESS
    first_res = client.post("/api/dispense", json={"order_id": order_id, "slot_id": slot_id})
    assert first_res.status_code == 200
    assert first_res.json()["dispensing_status"] == "DISPENSED"
    stock_after_first = first_res.json()["new_stock"]

    # SECOND dispense request with same order -> MUST BE REJECTED
    second_res = client.post("/api/dispense", json={"order_id": order_id, "slot_id": slot_id})
    assert second_res.status_code == 400
    assert "Medicine has already been dispensed for this order." == second_res.json()["detail"]

    # Verify stock was NOT decremented again
    conn = get_db_connection()
    current_stock = conn.execute("SELECT stock FROM products WHERE slot_id = ?", (slot_id,)).fetchone()["stock"]
    conn.close()
    assert current_stock == stock_after_first


# ===================================================================
# TEST 7: Payment Succeeds but Dispensing Simulator Fails
# Payment remains SUCCESS -> Dispensing status becomes FAILED -> Stock NOT reduced
# ===================================================================
def test_test7_simulator_failure_payment_remains_success():
    presc = helper_create_prescription(patient_id="PAT-107")
    order_id = presc["order_id"]
    slot_id = presc["slot_id"]

    # Create order & verify payment
    order_res = client.post("/api/payments/create-order", json={"order_id": order_id, "prescription_id": presc["prescription_id"]})
    rzp_order_id = order_res.json()["razorpay_order_id"]

    verify_res = client.post("/api/payments/verify", json={
        "order_id": order_id,
        "razorpay_order_id": rzp_order_id,
        "razorpay_payment_id": "pay_fail_test",
        "razorpay_signature": f"sig_test_{order_id}"
    })
    assert verify_res.status_code == 200
    assert verify_res.json()["payment_status"] == "SUCCESS"

    # Get stock before failed dispense
    conn = get_db_connection()
    stock_before = conn.execute("SELECT stock FROM products WHERE slot_id = ?", (slot_id,)).fetchone()["stock"]
    conn.close()

    # Trigger hardware simulator failure
    hardware_service.simulate_failure = True

    # Dispense request -> MUST FAIL WITH 500
    disp_res = client.post("/api/dispense", json={"order_id": order_id, "slot_id": slot_id})
    assert disp_res.status_code == 500

    # Verify:
    # 1. Payment status remains SUCCESS
    # 2. Dispense status is FAILED
    status_res = client.get(f"/api/payments/status/{order_id}")
    assert status_res.status_code == 200
    status_data = status_res.json()
    assert status_data["payment_status"] == "SUCCESS"
    assert status_data["dispense_status"] == "FAILED"

    # 3. Stock was NOT reduced
    conn = get_db_connection()
    stock_after = conn.execute("SELECT stock FROM products WHERE slot_id = ?", (slot_id,)).fetchone()["stock"]
    conn.close()
    assert stock_after == stock_before

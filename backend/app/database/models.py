from .connection import execute_query, get_db_connection

def init_db():
    conn = get_db_connection()
    cursor = conn.cursor()
    
    # 1. Products (Inventory)
    cursor.execute("""
    CREATE TABLE IF NOT EXISTS products (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        slot_id TEXT UNIQUE NOT NULL,
        name TEXT NOT NULL,
        description TEXT,
        price REAL NOT NULL,
        stock INTEGER NOT NULL,
        status TEXT NOT NULL DEFAULT 'AVAILABLE'
    )
    """)
    
    # 2. Users (for authentication of Doctors and Admins)
    cursor.execute("""
    CREATE TABLE IF NOT EXISTS users (
        username TEXT PRIMARY KEY,
        password_hash TEXT NOT NULL,
        role TEXT NOT NULL DEFAULT 'PATIENT' -- 'PATIENT', 'DOCTOR', 'ADMIN'
    )
    """)
    
    # 3. Doctors table
    cursor.execute("""
    CREATE TABLE IF NOT EXISTS doctors (
        doctor_id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        professional_credentials TEXT,
        specialization TEXT,
        verification_status TEXT NOT NULL DEFAULT 'UNVERIFIED', -- 'VERIFIED', 'UNVERIFIED'
        availability_status TEXT NOT NULL DEFAULT 'OFFLINE', -- 'AVAILABLE', 'BUSY', 'OFFLINE'
        online_status TEXT NOT NULL DEFAULT 'OFFLINE', -- 'ONLINE', 'OFFLINE'
        consultation_status TEXT NOT NULL DEFAULT 'FREE', -- 'FREE', 'CONSULTING'
        FOREIGN KEY (doctor_id) REFERENCES users(username)
    )
    """)
    
    # 4. Doctor availability history
    cursor.execute("""
    CREATE TABLE IF NOT EXISTS doctor_availability (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        doctor_id TEXT NOT NULL,
        status TEXT NOT NULL,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (doctor_id) REFERENCES doctors(doctor_id)
    )
    """)
    
    # 5. Doctor requests (Retained for legacy backward compatibility)
    cursor.execute("""
    CREATE TABLE IF NOT EXISTS doctor_requests (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        patient_id TEXT NOT NULL,
        language TEXT NOT NULL,
        symptoms TEXT NOT NULL,
        chat_history TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'PENDING',
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    )
    """)
    
    # 6. Consultations (Telemedicine sessions)
    cursor.execute("""
    CREATE TABLE IF NOT EXISTS consultations (
        consultation_id TEXT PRIMARY KEY,
        patient_id TEXT NOT NULL,
        doctor_id TEXT,
        start_time TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        end_time TIMESTAMP,
        status TEXT NOT NULL DEFAULT 'REQUESTED', -- 'REQUESTED', 'SEARCHING', 'DOCTOR_ASSIGNED', 'IN_PROGRESS', 'PRESCRIPTION_CREATED', 'COMPLETED', 'CANCELLED'
        symptoms_summary TEXT NOT NULL,
        language TEXT NOT NULL DEFAULT 'en',
        prescription_id INTEGER,
        consultation_notes TEXT,
        FOREIGN KEY (doctor_id) REFERENCES doctors(doctor_id)
    )
    """)
    
    # 7. Doctor prescriptions (Legacy & New tables mapping)
    cursor.execute("""
    CREATE TABLE IF NOT EXISTS doctor_prescriptions (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        request_id INTEGER UNIQUE,
        doctor_name TEXT NOT NULL,
        doctor_id TEXT NOT NULL,
        diagnosis TEXT NOT NULL,
        medicine_name TEXT NOT NULL,
        dosage TEXT NOT NULL,
        duration TEXT NOT NULL,
        instructions TEXT NOT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (request_id) REFERENCES doctor_requests(id)
    )
    """)
    
    # 8. Prescriptions (Structured Prescription Model)
    cursor.execute("""
    CREATE TABLE IF NOT EXISTS prescriptions (
        prescription_id INTEGER PRIMARY KEY AUTOINCREMENT,
        consultation_id TEXT UNIQUE NOT NULL,
        doctor_id TEXT NOT NULL,
        patient_id TEXT NOT NULL,
        medicine_name TEXT NOT NULL,
        dosage TEXT NOT NULL,
        frequency TEXT NOT NULL,
        duration TEXT NOT NULL,
        instructions TEXT NOT NULL,
        prescription_time TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        status TEXT NOT NULL DEFAULT 'ACTIVE', -- 'ACTIVE', 'CONFIRMED', 'CANCELLED'
        FOREIGN KEY (consultation_id) REFERENCES consultations(consultation_id),
        FOREIGN KEY (doctor_id) REFERENCES doctors(doctor_id)
    )
    """)
    
    # 9. Prescription Items (Proper structured relationships)
    cursor.execute("""
    CREATE TABLE IF NOT EXISTS prescription_items (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        prescription_id INTEGER NOT NULL,
        product_name TEXT NOT NULL,
        dosage TEXT,
        frequency TEXT,
        duration TEXT,
        instructions TEXT,
        FOREIGN KEY (prescription_id) REFERENCES prescriptions(prescription_id)
    )
    """)
    
    # 10. Chat Messages (Video call session logs)
    cursor.execute("""
    CREATE TABLE IF NOT EXISTS chat_messages (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        consultation_id TEXT NOT NULL,
        sender TEXT NOT NULL, -- 'PATIENT', 'DOCTOR', 'SYSTEM'
        message TEXT NOT NULL,
        timestamp TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (consultation_id) REFERENCES consultations(consultation_id)
    )
    """)
    
    # 11. Payments table
    cursor.execute("""
    CREATE TABLE IF NOT EXISTS payments (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        order_id TEXT UNIQUE NOT NULL,
        amount REAL NOT NULL,
        payment_method TEXT NOT NULL DEFAULT 'UPI',
        status TEXT NOT NULL DEFAULT 'PENDING', -- 'PENDING', 'SUCCESS', 'FAILED'
        transaction_reference TEXT,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    )
    """)
    
    # 12. Transactions
    cursor.execute("""
    CREATE TABLE IF NOT EXISTS transactions (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        order_id TEXT UNIQUE NOT NULL,
        prescription_id INTEGER,
        new_prescription_id INTEGER,
        slot_id TEXT NOT NULL,
        product_name TEXT NOT NULL,
        price REAL NOT NULL,
        payment_status TEXT NOT NULL,
        dispense_status TEXT NOT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (prescription_id) REFERENCES doctor_prescriptions(id),
        FOREIGN KEY (new_prescription_id) REFERENCES prescriptions(prescription_id)
    )
    """)
    
    # 13. Audit logs
    cursor.execute("""
    CREATE TABLE IF NOT EXISTS audit_logs (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        event_type TEXT NOT NULL,
        user_id TEXT,
        details TEXT,
        timestamp TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    )
    """)
    
    # Run migration to add new_prescription_id to transactions if missing
    try:
        cursor.execute("ALTER TABLE transactions ADD COLUMN new_prescription_id INTEGER")
    except Exception:
        pass
        
    conn.commit()
    conn.close()

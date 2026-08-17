import hashlib
from .connection import get_db_connection
from .models import init_db

def hash_password(password: str, salt: str = "vending_machine_salt") -> str:
    return hashlib.sha256((salt + password).encode('utf-8')).hexdigest()

def seed_db():
    init_db()
    conn = get_db_connection()
    cursor = conn.cursor()
    
    # 1. Seed Products
    cursor.execute("SELECT COUNT(*) FROM products")
    count = cursor.fetchone()[0]
    
    if count == 0:
        demo_products = [
            ("A01", "Paracetamol 500mg", "For pain relief and reducing fever.", 20.0, 10, "AVAILABLE"),
            ("A02", "Ibuprofen 400mg", "Anti-inflammatory pain reliever.", 30.0, 12, "AVAILABLE"),
            ("A03", "Cough Syrup 100ml", "Soothes throat irritation and cough.", 50.0, 8, "AVAILABLE"),
            ("A04", "Antacid Tablets", "Relieves heartburn, sour stomach, and acid indigestion.", 15.0, 15, "AVAILABLE"),
            ("A05", "First Aid Bandage Kit", "Hypoallergenic adhesive strip bandages.", 25.0, 5, "AVAILABLE")
        ]
        
        cursor.executemany("""
        INSERT INTO products (slot_id, name, description, price, stock, status)
        VALUES (?, ?, ?, ?, ?, ?)
        """, demo_products)
        conn.commit()
        
    # 2. Seed Users & Doctors
    cursor.execute("SELECT COUNT(*) FROM users")
    user_count = cursor.fetchone()[0]
    
    if user_count == 0:
        # User details: username, password, role
        users_to_seed = [
            ("steve", hash_password("steve123"), "DOCTOR"),
            ("jane", hash_password("jane123"), "DOCTOR"),
            ("alice", hash_password("alice123"), "DOCTOR"),
            ("admin", hash_password("admin123"), "ADMIN")
        ]
        
        cursor.executemany("""
        INSERT INTO users (username, password_hash, role)
        VALUES (?, ?, ?)
        """, users_to_seed)
        
        # Doctor details: doctor_id, name, credentials, specialization, verification_status, availability_status, online_status, consultation_status
        doctors_to_seed = [
            ("steve", "Dr. Steve (Demo)", "MBBS, MD (General Medicine) - DEMO ONLY", "General Physician", "VERIFIED", "AVAILABLE", "ONLINE", "FREE"),
            ("jane", "Dr. Jane (Demo)", "MBBS, DCH (Pediatrics) - DEMO ONLY", "Pediatrician", "VERIFIED", "AVAILABLE", "ONLINE", "FREE"),
            ("alice", "Dr. Alice (Demo - Unverified)", "Alternative Medicine - DEMO ONLY", "Homeopath", "UNVERIFIED", "AVAILABLE", "ONLINE", "FREE")
        ]
        
        cursor.executemany("""
        INSERT INTO doctors (doctor_id, name, professional_credentials, specialization, verification_status, availability_status, online_status, consultation_status)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        """, doctors_to_seed)
        
        conn.commit()
        
    conn.close()

if __name__ == "__main__":
    seed_db()

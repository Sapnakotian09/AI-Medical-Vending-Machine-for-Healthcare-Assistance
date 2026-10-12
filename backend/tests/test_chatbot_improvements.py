import pytest
from fastapi.testclient import TestClient
from unittest.mock import patch
import httpx

from app.main import app
from app.ai.chatbot import ChatbotService

client = TestClient(app)
chatbot_service = ChatbotService()

# =========================================================================
# TEST 1: Simple headache description
# =========================================================================
def test_case_1_simple_headache_description():
    payload = {"message": "I have a headache", "language": "en"}
    response = client.post("/api/chat", json=payload)
    assert response.status_code == 200
    data = response.json()
    
    assert data["detected_symptom"] == "headache"
    assert "headache" in data["response"].lower()
    # Asks a relevant follow-up question (duration)
    assert any(w in data["response"].lower() for w in ["when", "start", "how long"])
    assert data["requires_doctor"] is True
    assert data["is_emergency"] is False
    # Medically cautious: does not prescribe medicines or diagnose certainty
    assert "prescribe" not in data["response"].lower() or "cannot" in data["response"].lower()
    assert "paracetamol" not in data["response"].lower()

# =========================================================================
# TEST 2: Fever with duration and additional symptoms
# =========================================================================
def test_case_2_fever_with_duration_and_additional_symptoms():
    payload = {
        "message": "I have had a high fever for 3 days with chills and body ache",
        "language": "en"
    }
    response = client.post("/api/chat", json=payload)
    assert response.status_code == 200
    data = response.json()
    
    assert "fever" in data["detected_symptoms"]
    assert data["extracted_data"]["duration"] is not None
    # Acknowledges and adapts without asking already answered duration
    assert data["requires_doctor"] is True
    assert data["is_emergency"] is False

# =========================================================================
# TEST 3: Cold and cough described in different wording
# =========================================================================
def test_case_3_cold_and_cough_different_wording():
    payload = {
        "message": "My throat is scratchy and sore, and I have a running nose with sneezing",
        "language": "en"
    }
    response = client.post("/api/chat", json=payload)
    assert response.status_code == 200
    data = response.json()
    
    # Should identify cold and/or cough without needing exact rigid keywords
    assert any(s in data["detected_symptoms"] for s in ["cold", "cough"])
    assert data["requires_doctor"] is True
    assert data["is_emergency"] is False

# =========================================================================
# TEST 4: Message containing spelling mistakes
# =========================================================================
def test_case_4_spelling_mistakes():
    payload = {
        "message": "I am having sever hedache and fevr since yestarday",
        "language": "en"
    }
    response = client.post("/api/chat", json=payload)
    assert response.status_code == 200
    data = response.json()
    
    # Tolerates phonetic variations: hedache -> headache, fevr -> fever
    assert any(s in data["detected_symptoms"] for s in ["headache", "fever"])
    assert data["requires_doctor"] is True
    assert data["is_emergency"] is False

# =========================================================================
# TEST 5: Kannada symptoms
# =========================================================================
def test_case_5_kannada_symptoms():
    payload = {
        "message": "ನನಗೆ ನಿನ್ನೆಯಿಂದ ತೀವ್ರ ತಲೆನೋವು ಇದೆ",
        "language": "kn"
    }
    response = client.post("/api/chat", json=payload)
    assert response.status_code == 200
    data = response.json()
    
    assert data["detected_symptom"] == "headache"
    # Response must be in Kannada
    assert "ತಲೆನೋವು" in data["response"] or "ವಿಷಾದಿಸುತ್ತೇನೆ" in data["response"]
    assert data["requires_doctor"] is True
    assert data["is_emergency"] is False

# =========================================================================
# TEST 6: Hindi symptoms
# =========================================================================
def test_case_6_hindi_symptoms():
    payload = {
        "message": "मुझे दो दिन से बहुत तेज़ बुखार और बदन दर्द है",
        "language": "hi"
    }
    response = client.post("/api/chat", json=payload)
    assert response.status_code == 200
    data = response.json()
    
    assert any(s in data["detected_symptoms"] for s in ["fever", "body_pain"])
    # Response must be in Hindi
    assert "बुखार" in data["response"] or "खेद" in data["response"] or "दर्द" in data["response"]
    assert data["requires_doctor"] is True
    assert data["is_emergency"] is False

# =========================================================================
# TEST 7: Mixed language (Hinglish / Kanglish)
# =========================================================================
def test_case_7_mixed_language():
    # Hinglish message with English language selection
    payload_hi_en = {
        "message": "Mujhe kal se high fever hai aur sar dard bhi ho raha hai",
        "language": "en"
    }
    response_1 = client.post("/api/chat", json=payload_hi_en)
    assert response_1.status_code == 200
    data_1 = response_1.json()
    assert any(s in data_1["detected_symptoms"] for s in ["fever", "headache"])
    # Consistent output in selected language (English)
    assert "fever" in data_1["response"].lower() or "headache" in data_1["response"].lower()

    # Kanglish message with Kannada language selection
    payload_kn_en = {
        "message": "Nange 2 days inda heavy tale novu ide",
        "language": "kn"
    }
    response_2 = client.post("/api/chat", json=payload_kn_en)
    assert response_2.status_code == 200
    data_2 = response_2.json()
    assert "headache" in data_2["detected_symptoms"]
    # Consistent output in selected language (Kannada)
    assert "ತಲೆನೋವು" in data_2["response"]

# =========================================================================
# TEST 8: Unrelated question
# =========================================================================
def test_case_8_unrelated_question():
    payload = {
        "message": "What is the capital of France and tell me a joke?",
        "language": "en"
    }
    response = client.post("/api/chat", json=payload)
    assert response.status_code == 200
    data = response.json()
    
    assert data["stage"] == "out_of_scope"
    # Clarifies that it is a healthcare assistant for medical symptoms
    assert "healthcare assistant" in data["response"].lower() or "medical" in data["response"].lower()
    assert data["is_emergency"] is False

# =========================================================================
# TEST 9: Unclear message
# =========================================================================
def test_case_9_unclear_message():
    payload = {
        "message": "asdfghjk ???",
        "language": "en"
    }
    response = client.post("/api/chat", json=payload)
    assert response.status_code == 200
    data = response.json()
    
    assert data["stage"] == "unclear"
    # Does not invent an answer or hallucinate a disease
    assert any(w in data["response"].lower() for w in ["understand", "catch that", "clearly"])
    assert data["is_emergency"] is False

# =========================================================================
# TEST 10: Potential emergency warning sign (Red Flag)
# =========================================================================
def test_case_10_emergency_warning_sign():
    payload = {
        "message": "I have crushing chest pain radiating to my left arm and I cannot breathe",
        "language": "en"
    }
    response = client.post("/api/chat", json=payload)
    assert response.status_code == 200
    data = response.json()
    
    assert data["is_emergency"] is True
    assert data["stage"] == "emergency"
    # Directs to immediate emergency medical care (112 / 108 / emergency room)
    assert "emergency" in data["response"].lower()
    assert any(num in data["response"] for num in ["112", "108", "hospital"])

# =========================================================================
# TEST 11: Follow-up referring to an earlier answer (Multi-turn context)
# =========================================================================
def test_case_11_multi_turn_follow_up():
    # Turn 1: User says headache
    turn1_history = [
        {"sender": "assistant", "text": "Hello! I am your AI Healthcare Assistant."},
        {"sender": "user", "text": "I have a headache"},
        {"sender": "assistant", "text": "I'm sorry you are experiencing a headache. When did your symptoms start, or how long have you had them?"}
    ]
    
    # Turn 2: User responds to duration question
    payload_turn2 = {
        "message": "Since yesterday",
        "language": "en",
        "chat_history": turn1_history
    }
    response_2 = client.post("/api/chat", json=payload_turn2)
    assert response_2.status_code == 200
    data_2 = response_2.json()
    
    # Recognizes headache from history and duration from current turn
    assert data_2["detected_symptom"] == "headache"
    assert data_2["extracted_data"]["duration"] is not None
    # Adapts to ask next missing piece (severity), does NOT repeat duration question!
    assert "severity" in data_2["response"].lower() or "mild" in data_2["response"].lower()
    assert "when did your symptoms start" not in data_2["response"].lower()

    # Turn 3: User answers severity and indicates onset
    turn2_history = turn1_history + [
        {"sender": "user", "text": "Since yesterday"},
        {"sender": "assistant", "text": data_2["response"]}
    ]
    payload_turn3 = {
        "message": "It is moderate and gradual, no other symptoms",
        "language": "en",
        "chat_history": turn2_history
    }
    response_3 = client.post("/api/chat", json=payload_turn3)
    assert response_3.status_code == 200
    data_3 = response_3.json()
    
    # Ready for doctor: summarizes symptoms
    assert data_3["stage"] == "summarized"
    assert "summary" in data_3["response"].lower()
    assert data_3["symptom_summary"] is not None
    assert data_3["requires_doctor"] is True

# =========================================================================
# TEST 12: AI API failure or timeout fallback
# =========================================================================
def test_case_12_ai_api_failure_fallback():
    # Simulate a network timeout or API exception in an external call
    with patch("httpx.post", side_effect=httpx.TimeoutException("Connection timed out")):
        payload = {
            "message": "I have fever and shivering since morning",
            "language": "en"
        }
        response = client.post("/api/chat", json=payload)
        assert response.status_code == 200
        data = response.json()
        
        # Seamless deterministic local fallback: does not crash, does not fake success
        assert data["detected_symptom"] == "fever"
        assert len(data["response"]) > 10
        assert data["requires_doctor"] is True
        assert data["is_emergency"] is False

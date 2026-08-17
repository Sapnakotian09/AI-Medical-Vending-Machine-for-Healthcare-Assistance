import re
from .translations import AI_TRANSLATIONS

class ChatbotService:

    def __init__(self, default_lang: str = "en"):
        self.default_lang = default_lang

    def get_supported_languages(self) -> list:
        return ["en", "kn", "hi"]

    def _get_lang(self, lang: str) -> str:
        if lang in self.get_supported_languages():
            return lang
        return self.default_lang

    def process_message(self, message: str, lang: str = "en") -> dict:
        lang = self._get_lang(lang)
        msg_lower = message.lower()
        
        is_fever = bool(re.search(r'\b(fever|temp|hot| बुखार|ಜ್ವರ)\b', msg_lower))
        is_headache = bool(re.search(r'\b(headache|head pain|सिरदर्द|ತಲೆನೋವು)\b', msg_lower))
        is_cold = bool(re.search(r'\b(cold|flu|runny nose|जुकाम|ಶೀತ)\b', msg_lower))
        is_cough = bool(re.search(r'\b(cough|throat|खांसी|ಕೆಮ್ಮು)\b', msg_lower))
        is_body_pain = bool(re.search(r'\b(body pain|bodyache|muscle pain|दर्द|ನೋವು)\b', msg_lower))
        
        translations = AI_TRANSLATIONS[lang]
        
        if is_fever:
            symptom_key = "fever"
            response_text = translations["fever_info"] + "\n\n" + translations["not_diagnose"]
        elif is_headache:
            symptom_key = "headache"
            response_text = translations["headache_info"] + "\n\n" + translations["not_diagnose"]
        elif is_cold or is_cough:
            symptom_key = "cold_cough"
            response_text = translations["cold_cough_info"] + "\n\n" + translations["not_diagnose"]
        elif is_body_pain:
            symptom_key = "body_pain"
            response_text = translations["body_pain_info"] + "\n\n" + translations["not_diagnose"]
        else:
            symptom_key = "other"
            response_text = translations["welcome"] + "\n\n" + translations["not_diagnose"]
            
        response_text += "\n\n" + translations["doctor_connect"]

        return {
            "response": response_text,
            "detected_symptom": symptom_key,
            "disclaimer": translations["disclaimer"],
            "requires_doctor": True
        }

    def explain_prescription(self, medicine_name: str, instructions: str, dosage: str, duration: str, lang: str = "en") -> dict:
        lang = self._get_lang(lang)
        translations = AI_TRANSLATIONS[lang]
        
        explanation = translations["explain_prescription"].format(
            medicine_name=medicine_name,
            instructions=instructions,
            dosage=dosage,
            duration=duration
        )
        
        return {
            "explanation": explanation,
            "safety_warning": translations["safety_warning"],
            "disclaimer": translations["disclaimer"]
        }

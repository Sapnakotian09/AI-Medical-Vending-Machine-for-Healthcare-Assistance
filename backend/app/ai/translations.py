# AI Healthcare Assistant Multilingual Clinical Translations
# English (en), Kannada (kn), and Hindi (hi)

AI_TRANSLATIONS = {
    "en": {
        # Legacy & Core System Keys
        "welcome": "Hello! I am your AI Healthcare Assistant. How are you feeling today? Please describe your symptoms (e.g., fever, headache, cold, cough, body pain).",
        "disclaimer": "AI Healthcare Assistant provides informational and communication support. Medicine recommendations and prescriptions must be provided/approved by a qualified healthcare professional.",
        "not_diagnose": "As an AI assistant, I cannot diagnose medical conditions or prescribe medications. My role is to help gather your symptoms so that a qualified doctor can review them.",
        "doctor_connect": "Click the button below to connect with our qualified doctor for a video consultation. They will review your symptoms and provide a proper diagnosis.",
        "fever_info": "You mentioned having a fever. Please stay hydrated, rest, and keep track of your temperature.",
        "headache_info": "You mentioned having a headache. Resting in a quiet, dark room and staying hydrated may help.",
        "cold_cough_info": "You mentioned cold or cough symptoms. Stay hydrated, drink warm fluids, and get plenty of rest.",
        "body_pain_info": "You mentioned body pain. Avoid strenuous physical activity and rest comfortably.",
        "other_info": "I have noted your symptoms. Let us organize the details so our doctor can evaluate your condition.",
        "explain_prescription": "Your doctor has prescribed: {medicine_name}. Instructions: {instructions}. Dosage: {dosage} for {duration}. Please follow these directions exactly. Do you wish to proceed to payment?",
        "safety_warning": "Warning: Follow only the doctor's prescribed dosage. Do not exceed the recommended amount.",

        # Emergency Warning (Red Flag)
        "emergency_alert": "⚠️ MEDICAL EMERGENCY WARNING: Your symptoms may indicate a medical emergency requiring immediate attention. Please call emergency services (112 or 108) or go to the nearest emergency room immediately. Do not wait for a routine video consultation.",

        # Symptom Acknowledgements
        "ack_headache": "I'm sorry you are experiencing a headache.",
        "ack_fever": "I'm sorry to hear that you have a fever.",
        "ack_cold_cough": "I'm sorry to hear you have cold and cough symptoms.",
        "ack_body_pain": "I understand you are experiencing body aches.",
        "ack_stomach": "I understand you are having stomach discomfort.",
        "ack_general": "I'm sorry you are feeling unwell.",

        # Targeted Follow-up Questions (One at a time)
        "ask_duration": "When did your symptoms start, or how long have you had them?",
        "ask_severity": "How severe is your discomfort: mild, moderate, or severe? Also, did it begin suddenly or gradually?",
        "ask_associated_headache": "Are you also experiencing nausea, dizziness, or sensitivity to light?",
        "ask_associated_fever": "Do you also experience chills, sweating, or body aches?",
        "ask_associated_cold_cough": "Is your cough dry or with phlegm? Do you also have a sore throat?",
        "ask_associated_body_pain": "Is the pain all over your body or concentrated in specific muscles or joints?",
        "ask_associated_stomach": "Are you also experiencing nausea, vomiting, or loose motions?",
        "ask_associated_general": "Are you experiencing any other symptoms along with this?",

        # Symptom Summary
        "summary_intro": "Here is a summary of the symptoms you have reported:",
        "summary_symptoms_label": "Symptoms",
        "summary_duration_label": "Duration",
        "summary_severity_label": "Severity",
        "summary_associated_label": "Associated factors",
        "summary_outro": "I have summarized these details for your doctor consultation. Please click below to connect with our qualified doctor for an evaluation.",
        "not_specified": "Not specified",
        "none_reported": "None reported",

        # Scope & Clarification
        "out_of_scope": "I am an AI healthcare assistant designed to collect symptoms for your medical consultation. I cannot assist with non-medical questions. Please describe any health symptoms you are experiencing.",
        "unclear": "I did not quite understand that. Could you please describe your health symptoms clearly (for example: headache, fever, cold, cough, or body pain)?",
        "greeting": "Hello! I am your AI Healthcare Assistant. Please tell me what symptoms you are experiencing today.",
        "error_message": "An error occurred while processing your message. Please try again or connect directly with our doctor."
    },

    "kn": {
        # Legacy & Core System Keys
        "welcome": "ನಮಸ್ಕಾರ! ನಾನು ನಿಮ್ಮ ಎಐ ಆರೋಗ್ಯ ಸಹಾಯಕ. ಇಂದು ನೀವು ಹೇಗೆ ಭಾವಿಸುತ್ತಿದ್ದೀರಿ? ದಯವಿಟ್ಟು ನಿಮ್ಮ ರೋಗಲಕ್ಷಣಗಳನ್ನು ತಿಳಿಸಿ (ಉದಾಹರಣೆಗೆ ಜ್ವರ, ತಲೆನೋವು, ಶೀತ, ಕೆಮ್ಮು, ಮೈ-ಕೈ ನೋವು).",
        "disclaimer": "ಎಐ ಆರೋಗ್ಯ ಸಹಾಯಕರು ಮಾಹಿತಿ ಮತ್ತು ಸಂವಹನ ಬೆಂಬಲವನ್ನು ಮಾತ್ರ ಒದಗಿಸುತ್ತಾರೆ. ಔಷಧಿ ಶಿಫಾರಸುಗಳು ಮತ್ತು ಪ್ರಿಸ್ಕ್ರಿಪ್ಷನ್‌ಗಳನ್ನು ಅರ್ಹ ಆರೋಗ್ಯ ವೃತ್ತಿಪರರು ಒದಗಿಸಬೇಕು/ಅನುಮೋದಿಸಬೇಕು.",
        "not_diagnose": "ಎಐ ಸಹಾಯಕನಾಗಿ, ನಾನು ಕಾಯಿಲೆಗಳನ್ನು ಪತ್ತೆಹಚ್ಚಲು ಅಥವಾ ಔಷಧಿಗಳನ್ನು ಸೂಚಿಸಲು ಸಾಧ್ಯವಿಲ್ಲ. ಅರ್ಹ ವೈದ್ಯರು ಪರಿಶೀಲಿಸಲು ನಿಮ್ಮ ರೋಗಲಕ್ಷಣಗಳನ್ನು ಸಂಗ್ರಹಿಸುವುದು ನನ್ನ ಕೆಲಸವಾಗಿದೆ.",
        "doctor_connect": "ವೀಡಿಯೊ ಸಮಾಲೋಚನೆಗಾಗಿ ಅರ್ಹ ವೈದ್ಯರೊಂದಿಗೆ ಸಂಪರ್ಕ ಸಾಧಿಸಲು ಕೆಳಗಿನ ಬಟನ್ ಕ್ಲಿಕ್ ಮಾಡಿ. ಅವರು ನಿಮ್ಮ ವಿವರಗಳನ್ನು ಪರಿಶೀಲಿಸಿ ಸೂಕ್ತ ಸಲಹೆ ನೀಡುತ್ತಾರೆ.",
        "fever_info": "ನಿಮಗೆ ಜ್ವರ ಇದೆ ಎಂದು ತಿಳಿಸಿದ್ದೀರಿ. ದಯವಿಟ್ಟು ಸಾಕಷ್ಟು ನೀರು ಕುಡಿಯಿರಿ, ವಿಶ್ರಾಂತಿ ತೆಗೆದುಕೊಳ್ಳಿ ಮತ್ತು ತಾಪಮಾನವನ್ನು ಗಮನಿಸಿ.",
        "headache_info": "ನಿಮಗೆ ತಲೆನೋವು ಇದೆ ಎಂದು ತಿಳಿಸಿದ್ದೀರಿ. ಶಾಂತವಾದ, ಕತ್ತಲೆಯ ಕೋಣೆಯಲ್ಲಿ ವಿಶ್ರಾಂತಿ ಪಡೆಯುವುದು ಸಹಾಯ ಮಾಡಬಹುದು.",
        "cold_cough_info": "ನೀವು ಶೀತ ಅಥವಾ ಕೆಮ್ಮಿನ ಲಕ್ಷಣಗಳನ್ನು ತಿಳಿಸಿದ್ದೀರಿ. ಬೆಚ್ಚಗಿನ ದ್ರವಗಳನ್ನು ಕುಡಿಯಿರಿ ಮತ್ತು ಸಾಕಷ್ಟು ವಿಶ್ರಾಂತಿ ಪಡೆಯಿರಿ.",
        "body_pain_info": "ನೀವು ಮೈ-ಕೈ ನೋವಿನ ಬಗ್ಗೆ ತಿಳಿಸಿದ್ದೀರಿ. ಭಾರೀ ದೈಹಿಕ ಶ್ರಮವನ್ನು ತಪ್ಪಿಸಿ ಮತ್ತು ವಿಶ್ರಾಂತಿ ಪಡೆಯಿರಿ.",
        "other_info": "ನಿಮ್ಮ ರೋಗಲಕ್ಷಣಗಳನ್ನು ನಾನು ಗಮನಿಸಿದ್ದೇನೆ. ವೈದ್ಯರ ಸಮಾಲೋಚನೆಗಾಗಿ ವಿವರಗಳನ್ನು ಸಿದ್ಧಪಡಿಸೋಣ.",
        "explain_prescription": "ನಿಮ್ಮ ವೈದ್ಯರು ಸೂಚಿಸಿದ್ದಾರೆ: {medicine_name}. ಸೂಚನೆಗಳು: {instructions}. ಡೋಸೇಜ್: {duration} ರವರೆಗೆ {dosage}. ದಯವಿಟ್ಟು ಈ ನಿರ್ದೇಶನಗಳನ್ನು ನಿಖರವಾಗಿ ಪಾಲಿಸಿ. ನೀವು ಪಾವತಿಗೆ ಮುಂದುವರಿಯಲು ಬಯಸುವಿರಾ?",
        "safety_warning": "ಎಚ್ಚರಿಕೆ: ವೈದ್ಯರು ಸೂಚಿಸಿದ ಡೋಸೇಜ್ ಅನ್ನು ಮಾತ್ರ ಅನುಸರಿಸಿ. ಶಿಫಾರಸು ಮಾಡಿದ ಪ್ರಮಾಣವನ್ನು ಮೀರಬೇಡಿ.",

        # Emergency Warning (Red Flag)
        "emergency_alert": "⚠️ ತುರ್ತು ವೈದ್ಯಕೀಯ ಎಚ್ಚರಿಕೆ: ನಿಮ್ಮ ರೋಗಲಕ್ಷಣಗಳು ತುರ್ತು ಪರಿಸ್ಥಿತಿಯನ್ನು ಸೂಚಿಸುತ್ತಿರಬಹುದು. ದಯವಿಟ್ಟು ತಕ್ಷಣವೇ ತುರ್ತು ಸೇವೆಗಳಿಗೆ (112 ಅಥವಾ 108) ಕರೆ ಮಾಡಿ ಅಥವಾ ಹತ್ತಿರದ ಆಸ್ಪತ್ರೆಯ ತುರ್ತು ಚಿಕಿತ್ಸಾ ವಿಭಾಗಕ್ಕೆ ತೆರಳಿ. ದಿನನಿತ್ಯದ ವೀಡಿಯೊ ಸಮಾಲೋಚನೆಗಾಗಿ ಕಾಯಬೇಡಿ.",

        # Symptom Acknowledgements
        "ack_headache": "ನಿಮಗೆ ತಲೆನೋವು ಇರುವುದಕ್ಕೆ ವಿಷಾದಿಸುತ್ತೇನೆ.",
        "ack_fever": "ನಿಮಗೆ ಜ್ವರ ಬಂದಿರುವುದಕ್ಕೆ ವಿಷಾದಿಸುತ್ತೇನೆ.",
        "ack_cold_cough": "ನಿಮಗೆ ಶೀತ ಮತ್ತು ಕೆಮ್ಮಿನ ಸಮಸ್ಯೆ ಇರುವುದಕ್ಕೆ ವಿಷಾದಿಸುತ್ತೇನೆ.",
        "ack_body_pain": "ನಿಮಗೆ ಮೈ-ಕೈ ನೋವು ಇರುವುದು ನನಗೆ ಅರ್ಥವಾಗುತ್ತದೆ.",
        "ack_stomach": "ನಿಮಗೆ ಹೊಟ್ಟೆ ನೋವು ಇರುವುದು ನನಗೆ ಅರ್ಥವಾಗುತ್ತದೆ.",
        "ack_general": "ನೀವು ಅಸ್ವಸ್ಥರಾಗಿರುವುದಕ್ಕೆ ವಿಷಾದಿಸುತ್ತೇನೆ.",

        # Targeted Follow-up Questions (One at a time)
        "ask_duration": "ನಿಮ್ಮ ರೋಗಲಕ್ಷಣಗಳು ಯಾವಾಗ ಪ್ರಾರಂಭವಾದವು ಅಥವಾ ಎಷ್ಟು ಸಮಯದಿಂದ ಇವೆ?",
        "ask_severity": "ತೊಂದರೆಯ ತೀವ್ರತೆ ಹೇಗಿದೆ: ಸೌಮ್ಯ, ಮಧ್ಯಮ ಅಥವಾ ತೀವ್ರವೇ? ಇದು ಇದ್ದಕ್ಕಿದ್ದಂತೆ ಪ್ರಾರಂಭವಾಯಿತೇ ಅಥವಾ ನಿಧಾನವಾಗಿಯೇ?",
        "ask_associated_headache": "ನಿಮಗೆ ವಾಕರಿಕೆ, ತಲೆತಿರುಗುವಿಕೆ ಅಥವಾ ಬೆಳಕಿನ ಸೂಕ್ಷ್ಮತೆ ಇದೆಯೇ?",
        "ask_associated_fever": "ನಿಮಗೆ ಚಳಿ, ಬೆವರುವಿಕೆ ಅಥವಾ ಮೈ-ಕೈ ನೋವು ಕೂಡ ಇದೆಯೇ?",
        "ask_associated_cold_cough": "ಕೆಮ್ಮು ಒಣ ಕೆಮ್ಮೇ ಅಥವಾ ಕಫವಿದೆಯೇ? ಗಂಟಲು ನೋವು ಕೂಡ ಇದೆಯೇ?",
        "ask_associated_body_pain": "ನೋವು ಇಡೀ ದೇಹದಲ್ಲಿದೆಯೇ ಅಥವಾ ನಿರ್ದಿಷ್ಟ ಸ್ನಾಯು/ಕೀಲುಗಳಲ್ಲಿದೆಯೇ?",
        "ask_associated_stomach": "ನಿಮಗೆ ವಾಂತಿ, ವಾಕರಿಕೆ ಅಥವಾ ಭೇದಿ ಕೂಡ ಇದೆಯೇ?",
        "ask_associated_general": "ಇದರ ಜೊತೆಗೆ ನೀವು ಬೇರೆ ಯಾವುದೇ ರೋಗಲಕ್ಷಣಗಳನ್ನು ಅನುಭವಿಸುತ್ತಿದ್ದೀರಾ?",

        # Symptom Summary
        "summary_intro": "ನೀವು ತಿಳಿಸಿದ ರೋಗಲಕ್ಷಣಗಳ ಸಾರಾಂಶ ಇಲ್ಲಿದೆ:",
        "summary_symptoms_label": "ರೋಗಲಕ್ಷಣಗಳು",
        "summary_duration_label": "ಅವಧಿ",
        "summary_severity_label": "ತೀವ್ರತೆ",
        "summary_associated_label": "ಸಂಬಂಧಿತ ಲಕ್ಷಣಗಳು",
        "summary_outro": "ವೈದ್ಯರ ಸಮಾಲೋಚನೆಗಾಗಿ ನಾನು ಈ ವಿವರಗಳನ್ನು ಸಿದ್ಧಪಡಿಸಿದ್ದೇನೆ. ಅರ್ಹ ವೈದ್ಯರೊಂದಿಗೆ ವೀಡಿಯೊ ಸಮಾಲೋಚನೆಗೆ ಮುಂದುವರಿಯಲು ಕೆಳಗೆ ಕ್ಲಿಕ್ ಮಾಡಿ.",
        "not_specified": "ತಿಳಿಸಿಲ್ಲ",
        "none_reported": "ಯಾವುದೂ ಇಲ್ಲ",

        # Scope & Clarification
        "out_of_scope": "ನಾನು ವೈದ್ಯರ ಸಮಾಲೋಚನೆಗಾಗಿ ರೋಗಲಕ್ಷಣಗಳನ್ನು ಸಂಗ್ರಹಿಸಲು ವಿನ್ಯಾಸಗೊಳಿಸಲಾದ ಎಐ ಆರೋಗ್ಯ ಸಹಾಯಕ. ವೈದ್ಯಕೀಯೇತರ ವಿಷಯಗಳಲ್ಲಿ ನಾನು ಸಹಾಯ ಮಾಡಲು ಸಾಧ್ಯವಿಲ್ಲ. ದಯವಿಟ್ಟು ನಿಮ್ಮ ಆರೋಗ್ಯದ ರೋಗಲಕ್ಷಣಗಳನ್ನು ತಿಳಿಸಿ.",
        "unclear": "ನನಗೆ ಅದು ಸ್ಪಷ್ಟವಾಗಿ ಅರ್ಥವಾಗಲಿಲ್ಲ. ದಯವಿಟ್ಟು ನಿಮ್ಮ ಆರೋಗ್ಯ ರೋಗಲಕ್ಷಣಗಳನ್ನು ಸ್ಪಷ್ಟವಾಗಿ ವಿವರಿಸಿ (ಉದಾಹರಣೆಗೆ: ತಲೆನೋವು, ಜ್ವರ, ಶೀತ, ಕೆಮ್ಮು ಅಥವಾ ಮೈ-ಕೈ ನೋವು).",
        "greeting": "ನಮಸ್ಕಾರ! ನಾನು ನಿಮ್ಮ ಎಐ ಆರೋಗ್ಯ ಸಹಾಯಕ. ದಯವಿಟ್ಟು ನಿಮಗೆ ಯಾವ ರೋಗಲಕ್ಷಣಗಳಿವೆ ಎಂದು ತಿಳಿಸಿ.",
        "error_message": "ನಿಮ್ಮ ಸಂದೇಶವನ್ನು ಪ್ರಕ್ರಿಯೆಗೊಳಿಸುವಾಗ ದೋಷ ಸಂಭವಿಸಿದೆ. ದಯವಿಟ್ಟು ಪುನಃ ಪ್ರಯತ್ನಿಸಿ ಅಥವಾ ನೇರವಾಗಿ ವೈದ್ಯರೊಂದಿಗೆ ಸಂಪರ್ಕ ಸಾಧಿಸಿ."
    },

    "hi": {
        # Legacy & Core System Keys
        "welcome": "नमस्ते! मैं आपका एआई हेल्थकेयर असिस्टेंट हूं। आज आप कैसा महसूस कर रहे हैं? कृपया अपने लक्षण बताएं (जैसे बुखार, सिरदर्द, सर्दी, खांसी, शरीर में दर्द)।",
        "disclaimer": "एआई हेल्थकेयर असिस्टेंट केवल सूचनात्मक और संचार सहायता प्रदान करता है। दवा की सिफारिशें और नुस्खे एक योग्य स्वास्थ्य पेशेवर द्वारा प्रदान/अनुमोदित किए जाने चाहिए।",
        "not_diagnose": "एक एआई सहायक के रूप में, मैं बीमारियों का निदान या दवाएं नहीं लिख सकता। मेरा काम आपके लक्षणों को एकत्र करना है ताकि एक योग्य डॉक्टर उनकी समीक्षा कर सकें।",
        "doctor_connect": "ऑनलाइन डॉक्टर से वीडियो परामर्श के लिए नीचे दिए गए बटन पर क्लिक करें। वे आपकी स्थिति का मूल्यांकन करेंगे।",
        "fever_info": "आपने बुखार होने का उल्लेख किया है। कृपया पर्याप्त पानी पीएं, आराम करें और अपने तापमान पर नज़र रखें।",
        "headache_info": "आपने सिरदर्द होने का उल्लेख किया है। शांत, अंधेरे कमरे में आराम करने से मदद मिल सकती है।",
        "cold_cough_info": "आपने सर्दी या खांसी के लक्षणों का उल्लेख किया है। पर्याप्त पानी पीएं, गर्म तरल पदार्थ लें और आराम करें।",
        "body_pain_info": "आपने शरीर में दर्द का उल्लेख किया है। भारी शारीरिक परिश्रम से बचें और आराम करें।",
        "other_info": "मैंने आपकी समस्या नोट कर ली है। आइए विवरण एकत्र करें ताकि डॉक्टर समीक्षा कर सकें।",
        "explain_prescription": "आपके डॉक्टर ने लिखा है: {medicine_name}। निर्देश: {instructions}। खुराक: {duration} के लिए {dosage}। कृपया इन निर्देशों का ठीक से पालन करें। क्या आप भुगतान के लिए आगे बढ़ना चाहते हैं?",
        "safety_warning": "चेतावनी: केवल डॉक्टर द्वारा निर्धारित खुराक का पालन करें। अनुशंसित मात्रा से अधिक न लें।",

        # Emergency Warning (Red Flag)
        "emergency_alert": "⚠️ आपातकालीन चिकित्सा चेतावनी: आपके लक्षण एक आपातकालीन स्थिति का संकेत हो सकते हैं। कृपया तुरंत आपातकालीन सेवाओं (112 या 108) पर कॉल करें या निकटतम अस्पताल के आपातकालीन कक्ष में जाएं। सामान्य वीडियो परामर्श के लिए प्रतीक्षा न करें।",

        # Symptom Acknowledgements
        "ack_headache": "मुझे खेद है कि आपको सिरदर्द हो रहा है।",
        "ack_fever": "मुझे खेद है कि आपको बुखार है।",
        "ack_cold_cough": "मुझे खेद है कि आपको सर्दी और खांसी के लक्षण हैं।",
        "ack_body_pain": "मैं समझता हूं कि आपके शरीर में दर्द हो रहा है।",
        "ack_stomach": "मैं समझता हूं कि आपको पेट में समस्या हो रही है।",
        "ack_general": "मुझे खेद है कि आप अस्वस्थ महसूस कर रहे हैं।",

        # Targeted Follow-up Questions (One at a time)
        "ask_duration": "आपके लक्षण कब शुरू हुए, या कितने समय से हैं?",
        "ask_severity": "यह कितना गंभीर है: हल्का, मध्यम, या बहुत तेज? क्या यह अचानक शुरू हुआ या धीरे-धीरे?",
        "ask_associated_headache": "क्या आपको मतली, चक्कर आना या रोशनी से परेशानी भी हो रही है?",
        "ask_associated_fever": "क्या आपको ठंड लगना, पसीना आना या शरीर में दर्द भी है?",
        "ask_associated_cold_cough": "क्या खांसी सूखी है या बलगम वाली? क्या गले में खराश भी है?",
        "ask_associated_body_pain": "क्या दर्द पूरे शरीर में है या किसी खास मांसपेशी या जोड़ में?",
        "ask_associated_stomach": "क्या आपको उल्टी, मतली या दस्त की समस्या भी है?",
        "ask_associated_general": "क्या इसके साथ आपको कोई अन्य लक्षण भी महसूस हो रहे हैं?",

        # Symptom Summary
        "summary_intro": "आपके द्वारा बताए गए लक्षणों का सारांश इस प्रकार है:",
        "summary_symptoms_label": "लक्षण",
        "summary_duration_label": "अवधि",
        "summary_severity_label": "गंभीरता",
        "summary_associated_label": "संबंधित लक्षण",
        "summary_outro": "मैंने डॉक्टर के परामर्श के लिए ये विवरण तैयार कर लिए हैं। मूल्यांकन के लिए हमारे योग्य डॉक्टर से वीडियो परामर्श शुरू करने के लिए नीचे क्लिक करें।",
        "not_specified": "उल्लेख नहीं किया",
        "none_reported": "कोई नहीं",

        # Scope & Clarification
        "out_of_scope": "मैं एक एआई स्वास्थ्य सहायक हूं जो डॉक्टर के परामर्श के लिए आपके लक्षणों को इकट्ठा करने में मदद करता है। मैं गैर-चिकित्सीय प्रश्नों में सहायता नहीं कर सकता। कृपया अपने स्वास्थ्य लक्षणों का वर्णन करें।",
        "unclear": "मुझे वह ठीक से समझ नहीं आया। क्या आप कृपया अपने स्वास्थ्य लक्षणों को अधिक स्पष्ट रूप से बता सकते हैं (जैसे: सिरदर्द, बुखार, सर्दी, खांसी, या शरीर में दर्द)?",
        "greeting": "नमस्ते! मैं आपका एआई हेल्थकेयर असिस्टेंट हूं। कृपया मुझे बताएं कि आज आपको क्या लक्षण महसूस हो रहे हैं।",
        "error_message": "आपका संदेश संसाधित करते समय एक त्रुटि हुई। कृपया पुनः प्रयास करें या सीधे डॉक्टर से जुड़ें।"
    }
}

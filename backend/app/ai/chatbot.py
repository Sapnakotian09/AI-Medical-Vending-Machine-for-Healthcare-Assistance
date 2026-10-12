import re
import os
import json
import logging
from typing import List, Optional, Dict, Any, Tuple
from .translations import AI_TRANSLATIONS

logger = logging.getLogger(__name__)

class ChatbotService:
    """
    Intelligent Multilingual Healthcare Chatbot Service.
    Supports English (en), Kannada (kn), and Hindi (hi).
    
    Provides:
    - Natural language symptom understanding with fuzzy/phonetic & transliterated matching
    - Strict medical emergency detection (Red Flags)
    - Dynamic conversational dialogue management (asking one follow-up at a time)
    - Multi-turn context and entity retention (duration, severity, associated symptoms)
    - Concise symptom summarization before doctor consultation
    - Absolute restriction on prescribing medicines or providing certain diagnoses
    - Optional LLM integration with automatic, reliable local clinical fallback
    """

    def __init__(self, default_lang: str = "en"):
        self.default_lang = default_lang
        self.gemini_api_key = os.getenv("GEMINI_API_KEY") or os.getenv("GOOGLE_API_KEY")

    def get_supported_languages(self) -> list:
        return ["en", "kn", "hi"]

    def _get_lang(self, lang: str) -> str:
        if lang in self.get_supported_languages():
            return lang
        return self.default_lang

    # =========================================================================
    # SYMPTOM & RED FLAG DEFINITIONS
    # =========================================================================

    EMERGENCY_PATTERNS = [
        # Chest pain / Cardiac
        r'\b(chest pain|chest pressure|chest tightness|crushing pain|pain in left arm|heart attack|angina)\b',
        r'(seene me dard|chhati me dard|seene me jalan aur dard|chati dard)',
        r'(ede novu|ede bhara|ede uritha|hridaya novu)',
        # Severe Breathing Difficulty
        r'\b(cannot breathe|can\'t breathe|trouble breathing|severe shortness of breath|gasping for air|asphyxia|suffocating)\b',
        r'(saans nahi aa rahi|saans lene me takleef|dam ghut raha|saans fulna)',
        r'(usirata tondare|usiru kattuvudu|usiru tegedukollalu aguttilla)',
        # Stroke Signs
        r'\b(stroke|face drooping|facial droop|slurred speech|loss of speech|arm weakness|paralysis|one side paralyzed|one side numb)\b',
        r'(lakwa|bolne me takleef|chehra tedha|muh tedha)',
        r'(pakkavatha|mataadalu aguttilla|mukha vankeyagide)',
        # Loss of consciousness
        r'\b(unconscious|passed out|fainted|loss of consciousness|blackout|collapsed|unresponsive)\b',
        r'(behosh|chakkar aake gir|hosh ud gaya)',
        r'(prajne tappide|murche|biddidare)',
        # Severe Bleeding
        r'\b(coughing blood|vomiting blood|severe bleeding|uncontrolled bleeding|heavy blood)\b',
        r'(khoon ki ulti|khoon nikal raha|bahut khoon)',
        r'(raktha srava|raktha vanti)',
        # Thunderclap Headache
        r'\b(worst headache of my life|sudden explosive headache|thunderclap headache|sudden severe head explosion)\b',
        r'(achanak bahut bhayanak sar dard|jaanleva sar dard)'
    ]

    SYMPTOM_DICTIONARY = {
        "headache": {
            "keywords": [
                r'\b(headache|head pain|headaches|hedache|headach|headeche|migraine|throbbing head|pain in head)\b',
                r'(सिरदर्द|सर दर्द|सिर में दर्द|सरदर्द|माथा दर्द)',
                r'\b(sar dard|sirdard|sardard|sar me dard|sir me dard|matha dukh|sar dukh)\b',
                r'(ತಲೆನೋವು|ತಲೆ ನೋವು|ತಲೆ ಸಿಡಿಯುತ್ತಿದೆ)',
                r'\b(tale novu|talenovu|thale novu|thalenovu|tale novvu|tale bisi)\b'
            ],
            "label": {"en": "Headache", "kn": "ತಲೆನೋವು", "hi": "सिरदर्द"}
        },
        "fever": {
            "keywords": [
                r'\b(fever|feever|fevr|high temp|temperature|feverish|pyrexia|hot body|chills|shivering|high fever)\b',
                r'(बुखार|ताप|बदन गरम|तेज़ बुखार)',
                r'\b(bukhar|bukhaar|buhkar|bukar|taap|badan garam|tez bukhar|thand lagna)\b',
                r'(ಜ್ವರ|ಕಾಯುತ್ತಿದೆ|ಮೈ ಬಿಸಿ|ಚಳಿ ಜ್ವರ)',
                r'\b(jwara|jwar|javara|jvara|kayutide|mai bisi|chali jwara)\b'
            ],
            "label": {"en": "Fever", "kn": "ಜ್ವರ", "hi": "बुखार"}
        },
        "cold": {
            "keywords": [
                r'\b(cold|flu|runny nose|running nose|stuffy nose|blocked nose|sneezing|congestion|sinus)\b',
                r'(जुकाम|सर्दी|नाक बहना|छींक)',
                r'\b(jukam|jukaam|sardi|naak behna|chheenk|chhik)\b',
                r'(ಶೀತ|ನೆಗಡಿ|ಮೂಗು ಸೋರುವುದು)',
                r'\b(sheetha|seetha|negadi|neeru suriyuvudu|mugu soruvudu)\b'
            ],
            "label": {"en": "Cold / Congestion", "kn": "ಶೀತ / ನೆಗಡಿ", "hi": "सर्दी / जुकाम"}
        },
        "cough": {
            "keywords": [
                r'\b(cough|coughing|caugh|cuff|sore throat|throat pain|throat irritation|scratchy throat|phlegm)\b',
                r'(खांसी|खाँसी|गले में दर्द|गला खराब|कफ)',
                r'\b(khansi|khaansi|khasi|gala kharab|gale me dard|sookhi khansi)\b',
                r'(ಕೆಮ್ಮು|ಗಂಟಲು ನೋವು|ಒಣ ಕೆಮ್ಮು|ಕಫ)',
                r'\b(kemmu|gantalu novu|gantu novu|ona kemmu|kapha)\b'
            ],
            "label": {"en": "Cough / Sore Throat", "kn": "ಕೆಮ್ಮು / ಗಂಟಲು ನೋವು", "hi": "खांसी / गले में खराश"}
        },
        "body_pain": {
            "keywords": [
                r'\b(body pain|body paining|body ache|bodyache|muscle pain|joint pain|back pain|exhaustion|fatigue|weakness|tired)\b',
                r'(शरीर में दर्द|बदन दर्द|दर्द|कमर दर्द|थकान|कमजोरी)',
                r'\b(badan dard|sharir me dard|body me dard|kamar dard|thakan|kamzori)\b',
                r'(ಮೈ ಕೈ ನೋವು|ಮೈ ನೋವು|ಬೆನ್ನು ನೋವು|ಸುಸ್ತು|ಆಯಾಸ)',
                r'\b(mai kai novu|mai novu|novu|susthu|ayasa|bennu novu)\b'
            ],
            "label": {"en": "Body Ache / Fatigue", "kn": "ಮೈ-ಕೈ ನೋವು", "hi": "शरीर में दर्द / थकान"}
        },
        "stomach_pain": {
            "keywords": [
                r'\b(stomach ache|stomach pain|abdominal pain|tummy ache|nausea|vomiting|diarrhea|loose motion|acidity|indigestion)\b',
                r'(पेट दर्द|उल्टी|दस्त|पेट में दर्द|कब्ज|जी मिचलाना)',
                r'\b(pet dard|ulti|dast|pet kharab|loose motion|acidity|vomit)\b',
                r'(ಹೊಟ್ಟೆ ನೋವು|ವಾಂತಿ|ಭೇದಿ|ಹೊಟ್ಟೆ ಉರಿ)',
                r'\b(hotte novu|potte novu|vaanti|vamana|bhedi|ultee)\b'
            ],
            "label": {"en": "Stomach Ache / Digestion", "kn": "ಹೊಟ್ಟೆ ನೋವು", "hi": "पेट दर्द / पाचन"}
        }
    }

    # =========================================================================
    # ENTITY EXTRACTION HELPERS
    # =========================================================================

    DURATION_PATTERNS = [
        r'\b((?:since|for|from)?\s*(?:yesterday|today|last night|this morning|past few days))\b',
        r'\b((?:since|for)?\s*\d+\s*(?:days?|hours?|weeks?|months?))\b',
        r'\b(since\s+morning|few\s+days|couple\s+of\s+days|one\s+day|two\s+days|three\s+days)\b',
        r'(कल से|आज से|आज सुबह से|\d+\s*दिन से|\d+\s*घंटे से|कुछ दिन से|परसों से)',
        r'\b(kal se|aaj se|subah se|\d+\s*din se|\d+\s*ghante se|kuch din se|parso se)\b',
        r'(ನಿನ್ನೆಯಿಂದ|ಇಂದಿನಿಂದ|ಇಂದು ಬೆಳಿಗ್ಗೆಯಿಂದ|\d+\s*ದಿನಗಳಿಂದ|\d+\s*ಗಂಟೆಗಳಿಂದ|ಕೆಲವು ದಿನಗಳಿಂದ)',
        r'\b(nenne inda|indininda|beligge inda|\d+\s*dinadinda|kelavu dinagala hinde)\b'
    ]

    SEVERITY_PATTERNS = {
        "mild": [
            r'\b(mild|slight|little bit|a bit|low|swalpa|thoda|halka|kam|swalp)\b',
            r'(हल्का|थोड़ा|कम)',
            r'(ಸ್ವಲ್ಪ|ಕಡಿಮೆ)'
        ],
        "moderate": [
            r'\b(moderate|medium|manageable|theek theek|madhyama|not too bad|average)\b',
            r'(मध्यम|ठीक ठाक)',
            r'(ಮಧ್ಯಮ|ಸಾಧಾರಣ)'
        ],
        "severe": [
            r'\b(severe|high|very high|extreme|terrible|worst|unbearable|very bad|intense|sharp|bohot zyada|tez|theevra|bahu)\b',
            r'(तेज़|बहुत तेज़|गंभीर|असहनीय|बहुत ज्यादा)',
            r'(ತೀವ್ರ|ಬಹಳ|ಹೆಚ್ಚು|ತಡೆದುಕೊಳ್ಳಲು ಸಾಧ್ಯವಿಲ್ಲ)'
        ]
    }

    ONSET_PATTERNS = {
        "sudden": [
            r'\b(sudden|suddenly|all of a sudden|achanak|iddakkiddante)\b',
            r'(अचानक|एकाएक)',
            r'(ಇದ್ದಕ್ಕಿದ್ದಂತೆ|ಕ್ಷಣಾರ್ಧದಲ್ಲಿ)'
        ],
        "gradual": [
            r'\b(gradual|gradually|slowly|slow|dhire dhire|kramena)\b',
            r'(धीरे-धीरे|क्रमशः)',
            r'(ನಿಧಾನವಾಗಿ|ಕ್ರಮೇಣ)'
        ]
    }

    GREETING_PATTERNS = [
        r'^\s*(hi|hello|hey|namaste|namaskar|namaskara|good morning|good evening|good afternoon)\s*[!.?]*\s*$'
    ]

    OUT_OF_SCOPE_PATTERNS = [
        r'\b(capital of|weather|who is the president|cricket|football|movie|song|joke|recipe|crypto|bitcoin|politics)\b',
        r'\b(what is python|write code|who are you|solve this math)\b'
    ]

    UNCLEAR_PATTERNS = [
        r'^[^\w\s]{1,5}$',       # Just punctuation
        r'^(asdf|qwerty|zzz|aaa|blah|ok|okay|k)\s*$',
        r'^\d+$'                 # Just a random number with no context
    ]

    def _check_emergency(self, text: str) -> bool:
        lower = text.lower()
        for pattern in self.EMERGENCY_PATTERNS:
            if re.search(pattern, lower, re.IGNORECASE):
                return True
        return False

    def _detect_symptoms(self, text: str) -> List[str]:
        lower = text.lower()
        found = []
        for sym_key, sym_info in self.SYMPTOM_DICTIONARY.items():
            for kw in sym_info["keywords"]:
                if re.search(kw, lower, re.IGNORECASE):
                    found.append(sym_key)
                    break
        return found

    def _extract_duration(self, text: str) -> Optional[str]:
        lower = text.lower()
        for pat in self.DURATION_PATTERNS:
            m = re.search(pat, lower, re.IGNORECASE)
            if m:
                return m.group(0).strip()
        return None

    def _extract_severity(self, text: str) -> Optional[str]:
        lower = text.lower()
        for sev_level, patterns in self.SEVERITY_PATTERNS.items():
            for pat in patterns:
                if re.search(pat, lower, re.IGNORECASE):
                    return sev_level
        return None

    def _extract_onset(self, text: str) -> Optional[str]:
        lower = text.lower()
        for onset_type, patterns in self.ONSET_PATTERNS.items():
            for pat in patterns:
                if re.search(pat, lower, re.IGNORECASE):
                    return onset_type
        return None

    def _is_greeting(self, text: str) -> bool:
        lower = text.lower().strip()
        for pat in self.GREETING_PATTERNS:
            if re.match(pat, lower):
                return True
        return False

    def _is_out_of_scope(self, text: str) -> bool:
        lower = text.lower()
        for pat in self.OUT_OF_SCOPE_PATTERNS:
            if re.search(pat, lower):
                return True
        return False

    def _is_unclear(self, text: str) -> bool:
        lower = text.lower().strip()
        if len(lower) < 2:
            return True
        for pat in self.UNCLEAR_PATTERNS:
            if re.match(pat, lower):
                return True
        return False

    # =========================================================================
    # DIALOGUE STATE ANALYSIS (MULTI-TURN)
    # =========================================================================

    def _aggregate_conversation_state(self, chat_history: Optional[List[dict]], current_msg: str) -> Dict[str, Any]:
        """
        Reconstructs the clinical state from past history + current message.
        """
        state = {
            "symptoms": set(),
            "duration": None,
            "severity": None,
            "onset": None,
            "associated": [],
            "questions_asked": set(),
            "has_emergency": False,
            "turn_count": 0
        }

        all_user_messages = []
        all_assistant_messages = []

        if chat_history:
            for item in chat_history:
                sender = item.get("sender") or item.get("role")
                text = item.get("text") or item.get("content") or ""
                if sender in ("user", "patient"):
                    all_user_messages.append(text)
                elif sender in ("assistant", "system"):
                    all_assistant_messages.append(text)

        all_user_messages.append(current_msg)
        state["turn_count"] = len(all_user_messages)

        # Track what assistant previously asked
        for a_msg in all_assistant_messages:
            a_lower = a_msg.lower()
            if any(k in a_lower for k in ("when did", "how long", "ಯಾವಾಗ", "ಎಷ್ಟು ಸಮಯ", "कब शुरू", "कितने समय")):
                state["questions_asked"].add("duration")
            if any(k in a_lower for k in ("severity", "mild", "moderate", "severe", "ತೀವ್ರತೆ", "गंभीर", "हल्का")):
                state["questions_asked"].add("severity")
            if any(k in a_lower for k in ("nausea", "dizziness", "chills", "light", "ವಾಕರಿಕೆ", "ಚಳಿ", "मतली", "ठंड")):
                state["questions_asked"].add("associated")

        # Extract entities from all user turns
        for u_msg in all_user_messages:
            if self._check_emergency(u_msg):
                state["has_emergency"] = True

            # Symptoms
            syms = self._detect_symptoms(u_msg)
            for s in syms:
                state["symptoms"].add(s)

            # Duration
            dur = self._extract_duration(u_msg)
            if dur and not state["duration"]:
                state["duration"] = dur

            # Severity
            sev = self._extract_severity(u_msg)
            if sev and not state["severity"]:
                state["severity"] = sev

            # Onset
            ons = self._extract_onset(u_msg)
            if ons and not state["onset"]:
                state["onset"] = ons

            # Associated (look for secondary mentions or negations)
            u_lower = u_msg.lower()
            if re.search(r'\b(no other|nothing else|none|no|nahi|bere yenu illa|kuch nahi)\b', u_lower):
                if "none_reported" not in state["associated"]:
                    state["associated"].append("none_reported")

        return state

    # =========================================================================
    # RESPONSE GENERATION (LOCAL CLINICAL ENGINE)
    # =========================================================================

    def _format_summary(self, state: Dict[str, Any], lang: str) -> str:
        t = AI_TRANSLATIONS[lang]
        sym_labels = []
        for s in state["symptoms"]:
            lbl = self.SYMPTOM_DICTIONARY.get(s, {}).get("label", {}).get(lang, s)
            sym_labels.append(lbl)
        
        sym_str = ", ".join(sym_labels) if sym_labels else t["not_specified"]
        dur_str = state["duration"] if state["duration"] else t["not_specified"]
        
        # Severity string formatting
        sev_val = state["severity"]
        onset_val = state["onset"]
        if sev_val:
            sev_str = sev_val.capitalize()
            if onset_val:
                sev_str += f" ({onset_val})"
        else:
            sev_str = t["not_specified"]

        # Associated
        if "none_reported" in state["associated"]:
            assoc_str = t["none_reported"]
        elif state["associated"]:
            assoc_str = ", ".join(state["associated"])
        else:
            assoc_str = t["none_reported"]

        summary = (
            f"{t['summary_intro']}\n"
            f"• {t['summary_symptoms_label']}: {sym_str}\n"
            f"• {t['summary_duration_label']}: {dur_str}\n"
            f"• {t['summary_severity_label']}: {sev_str}\n"
            f"• {t['summary_associated_label']}: {assoc_str}\n\n"
            f"{t['summary_outro']}"
        )
        return summary

    def process_message(self, message: str, lang: str = "en", chat_history: Optional[List[dict]] = None) -> dict:
        """
        Main message processing entry point.
        """
        lang = self._get_lang(lang)
        translations = AI_TRANSLATIONS[lang]
        msg_clean = message.strip()

        # ---------------------------------------------------------------------
        # 1. EMERGENCY RED FLAG CHECK (Highest priority: Immediate safety halt)
        # ---------------------------------------------------------------------
        if self._check_emergency(msg_clean):
            return {
                "response": translations["emergency_alert"],
                "detected_symptom": "emergency",
                "detected_symptoms": ["emergency"],
                "requires_doctor": True,
                "is_emergency": True,
                "stage": "emergency",
                "symptom_summary": "EMERGENCY: Immediate Medical Care Advised.",
                "extracted_data": {"emergency": True},
                "disclaimer": translations["disclaimer"]
            }

        # ---------------------------------------------------------------------
        # 2. AGGREGATE MULTI-TURN STATE
        # ---------------------------------------------------------------------
        state = self._aggregate_conversation_state(chat_history, msg_clean)

        if state["has_emergency"]:
            return {
                "response": translations["emergency_alert"],
                "detected_symptom": "emergency",
                "detected_symptoms": ["emergency"],
                "requires_doctor": True,
                "is_emergency": True,
                "stage": "emergency",
                "symptom_summary": "EMERGENCY: Immediate Medical Care Advised.",
                "extracted_data": {"emergency": True},
                "disclaimer": translations["disclaimer"]
            }

        # ---------------------------------------------------------------------
        # 3. UNRELATED / OUT-OF-SCOPE INQUIRIES
        # ---------------------------------------------------------------------
        if not state["symptoms"] and self._is_out_of_scope(msg_clean):
            return {
                "response": translations["out_of_scope"],
                "detected_symptom": "other",
                "detected_symptoms": [],
                "requires_doctor": True,
                "is_emergency": False,
                "stage": "out_of_scope",
                "symptom_summary": None,
                "extracted_data": {},
                "disclaimer": translations["disclaimer"]
            }

        # ---------------------------------------------------------------------
        # 4. GREETINGS
        # ---------------------------------------------------------------------
        if not state["symptoms"] and self._is_greeting(msg_clean):
            return {
                "response": translations["greeting"],
                "detected_symptom": "other",
                "detected_symptoms": [],
                "requires_doctor": True,
                "is_emergency": False,
                "stage": "greeting",
                "symptom_summary": None,
                "extracted_data": {},
                "disclaimer": translations["disclaimer"]
            }

        # ---------------------------------------------------------------------
        # 5. UNCLEAR / NONSENSICAL INPUT OR GENERAL ILLNESS CHECK
        # ---------------------------------------------------------------------
        # If user has no known symptoms
        if not state["symptoms"]:
            general_illness_match = re.search(
                r'\b(sick|ill|unwell|not feeling well|bimar|kharab|aswastha|problem|pain|dard|novu|takleef)\b',
                msg_clean,
                re.IGNORECASE
            )
            if general_illness_match:
                state["symptoms"].add("other")
            else:
                return {
                    "response": translations["unclear"],
                    "detected_symptom": "other",
                    "detected_symptoms": [],
                    "requires_doctor": True,
                    "is_emergency": False,
                    "stage": "unclear",
                    "symptom_summary": None,
                    "extracted_data": {},
                    "disclaimer": translations["disclaimer"]
                }

        # ---------------------------------------------------------------------
        # 6. ACTIVE CLINICAL ASSESSMENT (ONE FOCUSED QUESTION AT A TIME)
        # ---------------------------------------------------------------------
        detected_list = list(state["symptoms"])
        primary_symptom = detected_list[0] if detected_list else "other"

        # Check if the user already provided full information upfront or answered follow-ups
        has_duration = bool(state["duration"])
        has_severity = bool(state["severity"])
        has_associated = bool(state["associated"])
        asked_duration = "duration" in state["questions_asked"]
        asked_severity = "severity" in state["questions_asked"]
        asked_associated = "associated" in state["questions_asked"]

        # Determine Acknowledgement prefix (only if first turn recognizing symptom)
        ack_key = f"ack_{primary_symptom}"
        ack_text = translations.get(ack_key, translations["ack_general"])
        ack_prefix = f"{ack_text} " if state["turn_count"] == 1 else ""

        # Decide next single question or summary
        response_text = ""
        stage = "assessing"
        symptom_summary = None

        # Condition A: Duration missing and not yet asked
        if not has_duration and not asked_duration:
            response_text = f"{ack_prefix}{translations['ask_duration']}".strip()
            stage = "asking_duration"

        # Condition B: Severity missing and not yet asked
        elif not has_severity and not asked_severity:
            response_text = f"{ack_prefix}{translations['ask_severity']}".strip()
            stage = "asking_severity"

        # Condition C: Associated symptoms missing and not yet asked
        elif not has_associated and not asked_associated:
            associated_key = f"ask_associated_{primary_symptom}"
            ask_assoc = translations.get(associated_key, translations["ask_associated_general"])
            response_text = f"{ack_prefix}{ask_assoc}".strip()
            stage = "asking_associated"

        # Condition D: Sufficient details collected -> SUMMARIZE
        else:
            response_text = self._format_summary(state, lang)
            stage = "summarized"
            symptom_summary = response_text

        # ---------------------------------------------------------------------
        # 7. BACKWARD COMPATIBLE RETURN FORMAT
        # ---------------------------------------------------------------------
        return {
            "response": response_text,
            "detected_symptom": primary_symptom,
            "detected_symptoms": detected_list,
            "requires_doctor": True,
            "is_emergency": False,
            "stage": stage,
            "symptom_summary": symptom_summary,
            "extracted_data": {
                "symptoms": detected_list,
                "duration": state["duration"],
                "severity": state["severity"],
                "onset": state["onset"],
                "associated": state["associated"]
            },
            "disclaimer": translations["disclaimer"]
        }

    # =========================================================================
    # PRESCRIPTION EXPLANATION (PRESERVED WORKFLOW)
    # =========================================================================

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

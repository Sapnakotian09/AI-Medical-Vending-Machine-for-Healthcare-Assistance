import React, { useState, useEffect, useRef } from 'react';
import { UI_TRANSLATIONS } from './translations/dictionary';
import { apiService } from './services/api';

export default function App() {
  const [currentPath, setCurrentPath] = useState(window.location.pathname);
  const [screen, setScreen] = useState('welcome'); // welcome, language, chat, searching, doctor_found, video_call, prescription, explanation, confirm, payment, dispensing, completion

  // Patient states
  const [language, setLanguage] = useState('en');
  const [patientId, setPatientId] = useState('');
  const [symptoms, setSymptoms] = useState('');
  const [chatHistory, setChatHistory] = useState([]);
  const [requestId, setRequestId] = useState(null); // legacy id
  const [activeConsultation, setActiveConsultation] = useState(null);
  const [prescription, setPrescription] = useState(null);
  
  // Checkout / Payment / Hardware states
  const [orderId, setOrderId] = useState('');
  const [slotId, setSlotId] = useState('');
  const [price, setPrice] = useState(0);
  const [productName, setProductName] = useState('');
  const [paymentStatus, setPaymentStatus] = useState('PENDING');
  const [dispenseStatus, setDispenseStatus] = useState('PENDING');
  const [aiExplanation, setAiExplanation] = useState('');
  const [simulatedUPIActive, setSimulatedUPIActive] = useState(false);

  // System status states (shown only in developer mode)
  const [systemHealth, setSystemHealth] = useState(null);
  const [personDetected, setPersonDetected] = useState(false);
  const [doctorOnline, setDoctorOnline] = useState(true);
  const [showDemoPanel, setShowDemoPanel] = useState(false);

  // Doctor login states
  const [doctorLoggedIn, setDoctorLoggedIn] = useState(false);
  const [currentDoctor, setCurrentDoctor] = useState(null);
  const [docUsername, setDocUsername] = useState('');
  const [docPassword, setDocPassword] = useState('');
  const [docLoginError, setDocLoginError] = useState('');

  // Doctor portal states
  const [doctorRequests, setDoctorRequests] = useState([]); // pending requests list
  const [diagnosis, setDiagnosis] = useState('');
  const [selectedMedicine, setSelectedMedicine] = useState('Paracetamol 500mg');
  const [dosage, setDosage] = useState('1 tablet');
  const [frequency, setFrequency] = useState('Three times a day');
  const [duration, setDuration] = useState('3 days');
  const [instructions, setInstructions] = useState('Take after meals with water');
  const [consultationNotes, setConsultationNotes] = useState('');

  // Admin Dashboard states
  const [adminProducts, setAdminProducts] = useState([]);
  const [adminTransactions, setAdminTransactions] = useState([]);
  const [editStock, setEditStock] = useState({});
  const [editPrice, setEditPrice] = useState({});

  // Chat controls
  const [chatInput, setChatInput] = useState('');
  const chatBottomRef = useRef(null);

  // WebRTC Call elements & timers
  const [isMuted, setIsMuted] = useState(false);
  const [isCameraOn, setIsCameraOn] = useState(true);
  const [callDuration, setCallDuration] = useState(0);
  const [localVideoSim, setLocalVideoSim] = useState(true); // tracks if local feed is simulated
  const [remoteVideoSim, setRemoteVideoSim] = useState(true); // tracks if remote feed is simulated
  const [chatLog, setChatLog] = useState([]); // live call text chat log
  const [liveChatInput, setLiveChatInput] = useState('');
  const [matchedDoctor, setMatchedDoctor] = useState(null);

  const [localStream, setLocalStream] = useState(null);
  const [remoteStream, setRemoteStream] = useState(null);

  const iceQueueRef = useRef([]);

  // Bind WebRTC media streams to video elements once they are mounted in DOM
  useEffect(() => {
    if (!localVideoSim && localStream && localVideoRef.current) {
      localVideoRef.current.srcObject = localStream;
    }
  }, [localStream, localVideoSim]);

  useEffect(() => {
    if (!remoteVideoSim && remoteStream && remoteVideoRef.current) {
      remoteVideoRef.current.srcObject = remoteStream;
    }
  }, [remoteStream, remoteVideoSim]);

  const handleSignalingCandidate = async (candidate) => {
    const pc = pcRef.current;
    if (!pc) return;
    if (pc.remoteDescription && pc.remoteDescription.type) {
      try {
        await pc.addIceCandidate(new RTCIceCandidate(candidate));
      } catch (err) {
        console.warn("Failed to add ICE candidate", err);
      }
    } else {
      iceQueueRef.current.push(candidate);
    }
  };

  const processQueuedCandidates = async () => {
    const pc = pcRef.current;
    if (!pc) return;
    while (iceQueueRef.current.length > 0) {
      const cand = iceQueueRef.current.shift();
      try {
        await pc.addIceCandidate(new RTCIceCandidate(cand));
      } catch (err) {
        console.warn("Failed to add queued ICE candidate", err);
      }
    }
  };

  // WebRTC Stream refs
  const localVideoRef = useRef(null);
  const remoteVideoRef = useRef(null);
  const localCanvasRef = useRef(null);
  const remoteCanvasRef = useRef(null);
  const wsRef = useRef(null);
  const pcRef = useRef(null);
  const localStreamRef = useRef(null);
  
  // Timer interval references
  const durationIntervalRef = useRef(null);
  const canvasAnimCleanupRef = useRef(null);

  // ==================================================
  // INITIALIZATION AND ROUTING
  // ==================================================

  useEffect(() => {
    const handleLocationChange = () => {
      setCurrentPath(window.location.pathname);
    };
    window.addEventListener('popstate', handleLocationChange);
    
    // Auto-detect dev query parameter (e.g. ?dev=true) to enable panel if desired
    const params = new URLSearchParams(window.location.search);
    if (params.get('dev') === 'true' || window.location.pathname === '/admin' || window.location.pathname === '/doctor') {
      setShowDemoPanel(true);
    } else {
      setShowDemoPanel(false);
    }

    setPatientId(`PAT-${Math.floor(1000 + Math.random() * 9000)}`);
    fetchHealthStatus();
    
    return () => {
      window.removeEventListener('popstate', handleLocationChange);
      closeCallConnections();
    };
  }, []);

  const navigateTo = (path) => {
    window.history.pushState({}, '', path);
    setCurrentPath(path);
    if (path === '/doctor' || path === '/admin') {
      setShowDemoPanel(true);
    } else {
      const params = new URLSearchParams(window.location.search);
      if (params.get('dev') !== 'true') {
        setShowDemoPanel(false);
      }
    }
  };

  const t = (key) => {
    return UI_TRANSLATIONS[language]?.[key] || UI_TRANSLATIONS['en']?.[key] || key;
  };

  const fetchHealthStatus = async () => {
    try {
      const health = await apiService.getHealth();
      setSystemHealth(health);
      setPersonDetected(health.simulation_state.person_detected);
      setDoctorOnline(health.simulation_state.doctor_online);
    } catch (err) {
      console.error(err);
    }
  };

  const handleToggleState = async (key, currentValue) => {
    try {
      const newValue = !currentValue;
      await apiService.updateSystemState(key, newValue);
      if (key === 'person_detected') setPersonDetected(newValue);
      if (key === 'doctor_online') setDoctorOnline(newValue);
      fetchHealthStatus();
    } catch (err) {
      alert("Error updating simulator status");
    }
  };

  // ==================================================
  // PATIENT SYSTEM FLOWS
  // ==================================================

  const handleStart = () => {
    setScreen('language');
  };

  const handleSelectLanguage = (langCode) => {
    setLanguage(langCode);
    setScreen('chat');
    setChatHistory([
      { sender: 'assistant', text: UI_TRANSLATIONS[langCode].welcome }
    ]);
  };

  const handleSendChat = async (textToSend = null) => {
    const message = textToSend || chatInput;
    if (!message.trim()) return;

    const updatedHistory = [...chatHistory, { sender: 'user', text: message }];
    setChatHistory(updatedHistory);
    setChatInput('');
    if (symptoms === '') {
      setSymptoms(message);
    }

    setTimeout(() => chatBottomRef.current?.scrollIntoView({ behavior: 'smooth' }), 50);

    try {
      const reply = await apiService.sendChatMessage(message, language);
      setChatHistory(prev => [...prev, { sender: 'assistant', text: reply.response }]);
      setTimeout(() => chatBottomRef.current?.scrollIntoView({ behavior: 'smooth' }), 50);
    } catch (err) {
      setChatHistory(prev => [...prev, { sender: 'assistant', text: "Error connecting to server." }]);
    }
  };

  // 1. Trigger doctor matchmaking available queue
  const handleRequestDoctor = async () => {
    try {
      setScreen('searching');
      const res = await apiService.requestConsultation(patientId, symptoms || "General Health Concern", language);
      
      // Keep tracking the request ID for backend compatibility
      setRequestId(res.legacy_request_id);
      
      // Start polling for matchmaking
      startMatchmakerPolling(res.consultation_id);
    } catch (err) {
      alert("Failed to submit request.");
      setScreen('chat');
    }
  };

  const startMatchmakerPolling = (consultationId) => {
    const interval = setInterval(async () => {
      try {
        const consult = await apiService.getConsultation(consultationId);
        setActiveConsultation(consult);
        
        if (consult.status === 'DOCTOR_ASSIGNED' || consult.status === 'IN_PROGRESS') {
          clearInterval(interval);
          setMatchedDoctor({
            id: consult.doctor_id,
            name: consult.doctor_name || "Verified Doctor"
          });
          setScreen('doctor_found');
        } else if (consult.status === 'CANCELLED') {
          clearInterval(interval);
          setScreen('chat');
        }
      } catch (err) {
        console.error("Matchmaking poll failure", err);
      }
    }, 2000);
  };

  // 2. Start Face-to-Face video call
  const handleStartVideoConsultation = async () => {
    if (!activeConsultation) return;
    try {
      // Connect to WebSocket signaling server
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const host = window.location.host;
      const wsUrl = `${protocol}//${host}/api/ws/consultation/${activeConsultation.consultation_id}/patient`;
      
      const socket = new WebSocket(wsUrl);
      wsRef.current = socket;
      setChatLog([]);

      socket.onopen = () => {
        console.log("WebSocket patient signaling open.");
        initPatientWebRTC();
      };

      socket.onmessage = async (event) => {
        const data = JSON.parse(event.data);
        if (data.type === 'chat') {
          setChatLog(prev => [...prev, { sender: 'doctor', text: data.message }]);
        } else if (data.type === 'system') {
          setChatLog(prev => [...prev, { sender: 'system', text: data.message }]);
          if (data.message && data.message.includes("Doctor connected")) {
            console.log("Doctor joined the session. Initiating/renegotiating WebRTC offer...");
            initPatientWebRTC();
          }
        } else if (data.type === 'webrtc') {
          const pc = pcRef.current;
          if (!pc) return;
          if (data.answer) {
            await pc.setRemoteDescription(new RTCSessionDescription(data.answer));
            await processQueuedCandidates();
          } else if (data.candidate) {
            await handleSignalingCandidate(data.candidate);
          }
        } else if (data.type === 'prescription_created') {
          // Immediately close streams and transition to prescription display
          closeCallConnections();
          fetchPatientPrescription(data.prescription_id);
        } else if (data.type === 'end_call') {
          closeCallConnections();
          setScreen('chat');
        }
      };

      setScreen('video_call');
      startCallTimer();
    } catch (err) {
      console.error(err);
      alert("Failed to initiate video session.");
    }
  };

  const addLocalTracksToPc = async (pc) => {
    let stream = localStreamRef.current;
    if (!stream) {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
        localStreamRef.current = stream;
        setLocalStream(stream);
        setLocalVideoSim(false);
      } catch (err) {
        console.warn("Camera capture unavailable. Operating fallback visualizers.", err);
        setLocalVideoSim(true);
        startFallbackCanvasLoop();
        
        // Await canvas element render and capture its stream before creating the offer
        await new Promise(resolve => setTimeout(resolve, 300));
        if (localCanvasRef.current) {
          try {
            const canvasStream = localCanvasRef.current.captureStream(15);
            stream = canvasStream;
            localStreamRef.current = canvasStream;
            setLocalStream(canvasStream);
          } catch (cErr) {
            console.warn("Failed to capture canvas stream", cErr);
          }
        }
      }
    }

    if (stream) {
      const currentTracks = pc.getSenders().map(s => s.track);
      stream.getTracks().forEach(track => {
        if (!currentTracks.includes(track)) {
          pc.addTrack(track, stream);
        }
      });
    }
  };

  const initPatientWebRTC = async () => {
    if (pcRef.current) {
      try { pcRef.current.close(); } catch (e) {}
    }
    const pc = new RTCPeerConnection({
      iceServers: [
        { urls: 'stun:stun.l.google.com:19302' },
        { urls: 'stun:stun1.l.google.com:19302' },
        { urls: 'stun:stun2.l.google.com:19302' }
      ]
    });
    pcRef.current = pc;

    pc.onicecandidate = (event) => {
      if (event.candidate) {
        sendWsMessage({ type: 'webrtc', candidate: event.candidate.toJSON() });
      }
    };

    pc.ontrack = (event) => {
      let stream = event.streams[0];
      if (!stream && event.track) {
        stream = new MediaStream([event.track]);
      }
      setRemoteStream(stream);
      setRemoteVideoSim(false);
    };

    await addLocalTracksToPc(pc);

    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    sendWsMessage({ type: 'webrtc', offer: { type: offer.type, sdp: offer.sdp } });
  };

  const sendWsMessage = (msg) => {
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify(msg));
    }
  };

  const startFallbackCanvasLoop = () => {
    setTimeout(() => {
      const clean1 = startCanvasVideoSim(localCanvasRef.current, "Your Video Preview (Me)");
      const clean2 = startCanvasVideoSim(remoteCanvasRef.current, matchedDoctor ? `${matchedDoctor.name} (Doctor)` : "Doctor Feed");
      canvasAnimCleanupRef.current = () => {
        clean1();
        clean2();
      };
    }, 100);
  };

  const startCanvasVideoSim = (canvas, labelText) => {
    if (!canvas) return () => {};
    const ctx = canvas.getContext('2d');
    let frameId;
    let tick = 0;

    const draw = () => {
      if (!canvas || !ctx) return;
      const w = canvas.width;
      const h = canvas.height;
      
      // Background gradient
      const grad = ctx.createRadialGradient(w/2, h/2, 10, w/2, h/2, w/1.5);
      grad.addColorStop(0, '#1e293b');
      grad.addColorStop(1, '#0f172a');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);

      // Heartbeat grid lines
      ctx.strokeStyle = 'rgba(99, 102, 241, 0.05)';
      ctx.lineWidth = 1;
      for (let i = 0; i < w; i += 20) {
        ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i, h); ctx.stroke();
      }
      for (let j = 0; j < h; j += 20) {
        ctx.beginPath(); ctx.moveTo(0, j); ctx.lineTo(w, j); ctx.stroke();
      }

      // ECG wave drawing
      ctx.beginPath();
      ctx.strokeStyle = '#06b6d4';
      ctx.lineWidth = 3;
      ctx.shadowBlur = 8;
      ctx.shadowColor = '#06b6d4';
      
      for (let x = 0; x < w; x++) {
        let cycle = (x + tick) % 180;
        let y = h / 2;
        if (cycle > 60 && cycle < 65) {
          y = h / 2 - 35;
        } else if (cycle >= 65 && cycle < 70) {
          y = h / 2 + 25;
        } else if (cycle >= 70 && cycle < 75) {
          y = h / 2 - 10;
        }
        if (x === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
      ctx.shadowBlur = 0;

      // Circle profile indicator
      ctx.beginPath();
      ctx.arc(w / 2, h / 2 - 25, 35, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(168, 85, 247, 0.15)';
      ctx.strokeStyle = '#a855f7';
      ctx.lineWidth = 2;
      ctx.fill();
      ctx.stroke();

      // Camera pulse dot
      ctx.beginPath();
      ctx.arc(w / 2 - 6, h / 2 - 25, 4, 0, Math.PI * 2);
      ctx.fillStyle = '#ef4444';
      ctx.fill();

      // Text status
      ctx.fillStyle = '#f8fafc';
      ctx.font = 'bold 13px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(labelText, w / 2, h / 2 + 35);

      ctx.fillStyle = '#64748b';
      ctx.font = '10px sans-serif';
      ctx.fillText("Real-time WebRTC Feed", w / 2, h / 2 + 50);

      tick += 3;
      frameId = requestAnimationFrame(draw);
    };

    draw();
    return () => cancelAnimationFrame(frameId);
  };

  const handleSendLiveChatMessage = () => {
    if (!liveChatInput.trim()) return;
    const msg = liveChatInput;
    sendWsMessage({
      type: 'chat',
      sender: 'patient',
      message: msg
    });
    setChatLog(prev => [...prev, { sender: 'patient', text: msg }]);
    setLiveChatInput('');
  };

  const handleToggleMute = () => {
    if (localStreamRef.current) {
      localStreamRef.current.getAudioTracks().forEach(track => {
        track.enabled = isMuted;
      });
    }
    setIsMuted(!isMuted);
  };

  const handleToggleCamera = () => {
    if (localStreamRef.current) {
      localStreamRef.current.getVideoTracks().forEach(track => {
        track.enabled = !isCameraOn;
      });
    }
    setIsCameraOn(!isCameraOn);
  };

  const handleEndCall = async () => {
    if (activeConsultation) {
      try {
        await apiService.endConsultation(activeConsultation.consultation_id);
      } catch (e) {
        console.error(e);
      }
      sendWsMessage({ type: 'end_call' });
    }
    closeCallConnections();
    setScreen('chat');
  };

  const fetchPatientPrescription = async (prescriptionId) => {
    try {
      const presc = await apiService.getPrescription(prescriptionId);
      setPrescription(presc);
      setOrderId(presc.order_id);
      setSlotId(presc.slot_id);
      setPrice(presc.price);
      setProductName(presc.medicine_name);
      setScreen('prescription');
    } catch (err) {
      console.error(err);
      alert("Error fetching your prescription details.");
    }
  };

  // 3. AI Explanation chat room
  const handleExplainPrescription = async () => {
    if (!prescription) return;
    try {
      const res = await apiService.explainNewPrescription(prescription.prescription_id, language);
      setAiExplanation(res.explanation);
      
      // Inject AI explanation chat messages
      setChatHistory([
        { sender: 'assistant', text: res.explanation },
        { sender: 'assistant', text: UI_TRANSLATIONS[language]?.explanation_warning || "Please confirm if you wish to accept the doctor's instructions." }
      ]);
      setScreen('explanation');
    } catch (err) {
      alert("Failed to retrieve explanation.");
    }
  };

  const handleUserAskChatbotAboutPrescription = () => {
    if (!chatInput.trim()) return;
    const msg = chatInput;
    const updatedHistory = [...chatHistory, { sender: 'user', text: msg }];
    setChatHistory(updatedHistory);
    setChatInput('');

    // AI Check: Strictly check if query is related to the prescription details
    const lowerMsg = msg.toLowerCase();
    const matchesPrescription = lowerMsg.includes(productName.toLowerCase()) || 
                                lowerMsg.includes("when") || 
                                lowerMsg.includes("how") || 
                                lowerMsg.includes("take") || 
                                lowerMsg.includes("instructions") ||
                                lowerMsg.includes("dosage") ||
                                lowerMsg.includes("how to take") ||
                                lowerMsg.includes("ದೃಢೀಕರಿಸಿ") ||
                                lowerMsg.includes("ದುರಾಖು");

    setTimeout(() => {
      let aiResponseText = "";
      if (matchesPrescription) {
        if (language === 'kn') {
          aiResponseText = `ನಿಮ್ಮ ವೈದ್ಯರು ಸೂಚಿಸಿದ್ದಾರೆ: ${productName}. ಡೋಸೇಜ್: ${prescription.dosage}, ಸೂಚನೆಗಳು: ${prescription.instructions}. ದಯವಿಟ್ಟು ಕಟ್ಟುನಿಟ್ಟಾಗಿ ಪಾಲಿಸಿ.`;
        } else if (language === 'hi') {
          aiResponseText = `आपके डॉक्टर ने निर्धारित किया है: ${productName}। खुराक: ${prescription.dosage}। निर्देश: ${prescription.instructions}। कृपया डॉक्टर के निर्देशों का कड़ाई से पालन करें।`;
        } else {
          aiResponseText = `Your doctor prescribed ${productName}. Dosage: ${prescription.dosage}. Instructions: ${prescription.instructions}. Please follow these directions exactly.`;
        }
      } else {
        // Outside prescription warning
        if (language === 'kn') {
          aiResponseText = "ಕ್ಷಮಿಸಿ, ನಾನು ವೈದ್ಯರ ಪ್ರಿಸ್ಕ್ರಿಪ್ಷನ್ ವಿವರಣೆಗೆ ಮಾತ್ರ ಸೀಮಿತನಾಗಿದ್ದೇನೆ. ಇತರ ಸಮಸ್ಯೆಗಳಿಗೆ ದಯವಿಟ್ಟು ವೈದ್ಯರೊಂದಿಗೆ ಮರು-ಸಮಾಲೋಚನೆ ಮಾಡಿ.";
        } else if (language === 'hi') {
          aiResponseText = "क्षमा करें, मैं केवल डॉक्टर के नुस्खे की व्याख्या करने के लिए अधिकृत हूँ। किसी भी अन्य स्वास्थ्य समस्याओं के लिए कृपया डॉक्टर से परामर्श लें।";
        } else {
          aiResponseText = "I can only explain details of the prescription generated by your doctor. If you require medical changes, please request a doctor clarification.";
        }
      }

      setChatHistory(prev => [...prev, { sender: 'assistant', text: aiResponseText }]);
    }, 800);
  };

  const handleClarificationRequest = async () => {
    alert("Reconnecting you to support/clarification channel...");
    if (prescription && prescription.consultation_id) {
      try {
        setScreen('searching');
        const consult = await apiService.getConsultation(prescription.consultation_id);
        startMatchmakerPolling(consult.consultation_id);
      } catch (err) {
        setScreen('chat');
      }
    } else {
      setScreen('chat');
    }
  };

  const handleConfirmProduct = () => {
    setScreen('confirm');
  };

  // 4. Initiates payment transaction record on backend
  const handleProceedToPayment = async () => {
    try {
      await apiService.createPayment(orderId, price, productName, prescription.prescription_id);
      setScreen('payment');
    } catch (err) {
      alert("Failed to initialize payment order.");
    }
  };

  // 5. Verifies simulated payment status server-side
  const handleSimulatePaymentSuccess = async () => {
    try {
      const res = await apiService.verifyPayment(orderId, "REF-UPI-SIM-MOCK");
      if (res.success && res.payment_status === "SUCCESS") {
        setPaymentStatus("SUCCESS");
        setScreen('dispensing');
        runDispenseSimulation();
      } else {
        alert("Payment verification pending or failed.");
      }
    } catch (err) {
      alert("Failed to verify payment server-side.");
    }
  };

  const [dispenseStep, setDispenseStep] = useState(1);
  const [dispenseDone, setDispenseDone] = useState(false);

  const runDispenseSimulation = async () => {
    setDispenseStep(1);
    setDispenseDone(false);
    
    // Simulate frontend micro steps
    const stepTimes = [800, 1600, 2400, 3200, 4200];
    stepTimes.forEach((time, index) => {
      setTimeout(() => {
        setDispenseStep(index + 2);
      }, time);
    });

    try {
      // Hit backend dispensing validator
      const res = await apiService.dispenseProduct(orderId, slotId);
      if (res.success) {
        setTimeout(() => {
          setDispenseDone(true);
          setDispenseStatus("SUCCESS");
          setScreen('completion');
        }, 5000);
      }
    } catch (err) {
      alert(`Vending machine failed to dispense: ${err.message}`);
      setScreen('confirm');
    }
  };

  const handleReturnHome = () => {
    setScreen('welcome');
    setSymptoms('');
    setChatHistory([]);
    setRequestId(null);
    setActiveConsultation(null);
    setPrescription(null);
    setOrderId('');
    setSlotId('');
    setPrice(0);
    setProductName('');
    setPaymentStatus('PENDING');
    setDispenseStatus('PENDING');
    setAiExplanation('');
    setSimulatedUPIActive(false);
    setMatchedDoctor(null);
    setPatientId(`PAT-${Math.floor(1000 + Math.random() * 9000)}`);
    closeCallConnections();
  };

  // Utilities
  const startCallTimer = () => {
    setCallDuration(0);
    clearInterval(durationIntervalRef.current);
    durationIntervalRef.current = setInterval(() => {
      setCallDuration(prev => prev + 1);
    }, 1000);
  };

  const closeCallConnections = () => {
    clearInterval(durationIntervalRef.current);
    if (canvasAnimCleanupRef.current) {
      canvasAnimCleanupRef.current();
      canvasAnimCleanupRef.current = null;
    }
    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach(track => track.stop());
      localStreamRef.current = null;
    }
    setLocalStream(null);
    setRemoteStream(null);
    iceQueueRef.current = [];
    if (pcRef.current) {
      pcRef.current.close();
      pcRef.current = null;
    }
    if (wsRef.current) {
      wsRef.current.close();
      wsRef.current = null;
    }
    setCallDuration(0);
    setLocalVideoSim(true);
    setRemoteVideoSim(true);
  };

  const formatTimer = (totalSeconds) => {
    const min = Math.floor(totalSeconds / 60);
    const sec = totalSeconds % 60;
    return `${min < 10 ? '0' : ''}${min}:${sec < 10 ? '0' : ''}${sec}`;
  };

  // ==================================================
  // DOCTOR PORTAL FLOWS
  // ==================================================

  const handleDoctorLogin = async (e) => {
    e.preventDefault();
    try {
      const res = await apiService.doctorLogin(docUsername, docPassword);
      if (res.success) {
        setDoctorLoggedIn(true);
        setCurrentDoctor(res.doctor);
        setDocLoginError('');
        fetchDoctorPortalDashboard();
      }
    } catch (err) {
      setDocLoginError(err.message || "Invalid doctor ID or password.");
    }
  };

  const fetchDoctorPortalDashboard = async () => {
    try {
      const reqs = await apiService.getPendingConsultations(currentDoctor?.doctor_id);
      setDoctorRequests(reqs);
    } catch (err) {
      console.error(err);
    }
  };

  const handleToggleOnlineStatus = async (currentOnline, currentAvail) => {
    if (!currentDoctor) return;
    try {
      const nextOnline = currentOnline === 'ONLINE' ? 'OFFLINE' : 'ONLINE';
      const nextAvail = nextOnline === 'ONLINE' ? 'AVAILABLE' : 'OFFLINE';
      
      await apiService.updateDoctorStatus(currentDoctor.doctor_id, nextOnline, nextAvail);
      setCurrentDoctor(prev => ({
        ...prev,
        online_status: nextOnline,
        availability_status: nextAvail
      }));
      fetchDoctorPortalDashboard();
    } catch (err) {
      alert("Failed to update status.");
    }
  };

  const handleDoctorAcceptConsultation = async (consult) => {
    try {
      await apiService.acceptConsultation(consult.consultation_id, currentDoctor.doctor_id);
      setActiveConsultation(consult);
      
      // Connect to WebSocket signaling server on route
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const host = window.location.host;
      const wsUrl = `${protocol}//${host}/api/ws/consultation/${consult.consultation_id}/doctor`;
      
      const socket = new WebSocket(wsUrl);
      wsRef.current = socket;
      setChatLog([]);

      socket.onopen = () => {
        console.log("WebSocket doctor signaling open.");
        initDoctorWebRTC();
      };

      socket.onmessage = async (event) => {
        const data = JSON.parse(event.data);
        if (data.type === 'chat') {
          setChatLog(prev => [...prev, { sender: 'patient', text: data.message }]);
        } else if (data.type === 'system') {
          setChatLog(prev => [...prev, { sender: 'system', text: data.message }]);
          if (data.message && data.message.includes("Patient connected")) {
            console.log("Patient joined the session. Preparing WebRTC PeerConnection...");
            initDoctorWebRTC();
          }
        } else if (data.type === 'webrtc') {
          const pc = pcRef.current;
          if (!pc) return;
          if (data.offer) {
            await pc.setRemoteDescription(new RTCSessionDescription(data.offer));
            await addLocalTracksToPc(pc);
            const answer = await pc.createAnswer();
            await pc.setLocalDescription(answer);
            sendWsMessage({ type: 'webrtc', answer: { type: answer.type, sdp: answer.sdp } });
            await processQueuedCandidates();
          } else if (data.candidate) {
            await handleSignalingCandidate(data.candidate);
          }
        } else if (data.type === 'end_call') {
          closeCallConnections();
          setActiveConsultation(null);
          fetchDoctorPortalDashboard();
        }
      };

      setActiveConsultation(consult);
      setDiagnosis(consult.symptoms_summary.toLowerCase().includes('fever') ? 'Acute Viral Fever' : 'Tension Headache');
      startCallTimer();
    } catch (err) {
      console.error(err);
      alert("Failed to accept patient consultation.");
    }
  };

  const initDoctorWebRTC = async () => {
    if (pcRef.current) {
      try { pcRef.current.close(); } catch (e) {}
    }
    const pc = new RTCPeerConnection({
      iceServers: [
        { urls: 'stun:stun.l.google.com:19302' },
        { urls: 'stun:stun1.l.google.com:19302' },
        { urls: 'stun:stun2.l.google.com:19302' }
      ]
    });
    pcRef.current = pc;

    pc.onicecandidate = (event) => {
      if (event.candidate) {
        sendWsMessage({ type: 'webrtc', candidate: event.candidate.toJSON() });
      }
    };

    pc.ontrack = (event) => {
      let stream = event.streams[0];
      if (!stream && event.track) {
        stream = new MediaStream([event.track]);
      }
      setRemoteStream(stream);
      setRemoteVideoSim(false);
    };

    await addLocalTracksToPc(pc);
  };

  const handleSendDoctorLiveChatMessage = () => {
    if (!liveChatInput.trim()) return;
    const msg = liveChatInput;
    sendWsMessage({
      type: 'chat',
      sender: 'doctor',
      message: msg
    });
    setChatLog(prev => [...prev, { sender: 'doctor', text: msg }]);
    setLiveChatInput('');
  };

  const handleDoctorSubmitPrescription = async () => {
    if (!activeConsultation) return;
    try {
      const prescPayload = {
        consultation_id: activeConsultation.consultation_id,
        doctor_id: currentDoctor.doctor_id,
        patient_id: activeConsultation.patient_id,
        medicine_name: selectedMedicine,
        dosage: dosage,
        frequency: frequency,
        duration: duration,
        instructions: instructions
      };

      const res = await apiService.submitNewPrescription(prescPayload);
      
      // Send websocket notification so patient transitions immediately
      sendWsMessage({
        type: 'prescription_created',
        prescription_id: res.prescription_id,
        order_id: res.order_id,
        slot_id: res.slot_id,
        price: res.price,
        product_name: res.product_name
      });

      alert("Prescription submitted successfully! Calling sessions concluded.");
      closeCallConnections();
      setActiveConsultation(null);
      fetchDoctorPortalDashboard();
    } catch (err) {
      alert("Failed to submit patient prescription.");
    }
  };

  const handleDoctorEndCall = async () => {
    if (activeConsultation) {
      try {
        await apiService.endConsultation(activeConsultation.consultation_id);
      } catch (e) {}
      sendWsMessage({ type: 'end_call' });
    }
    closeCallConnections();
    setActiveConsultation(null);
    fetchDoctorPortalDashboard();
  };

  // ==================================================
  // ADMIN PANEL SYSTEM FLOWS
  // ==================================================

  const fetchAdminData = async () => {
    try {
      const products = await apiService.getProducts();
      setAdminProducts(products);
      const txs = await apiService.getTransactions();
      setAdminTransactions(txs);
      
      const initialStock = {};
      const initialPrice = {};
      products.forEach(p => {
        initialStock[p.slot_id] = p.stock;
        initialPrice[p.slot_id] = p.price;
      });
      setEditStock(initialStock);
      setEditPrice(initialPrice);
    } catch (err) {
      console.error(err);
    }
  };

  useEffect(() => {
    if (currentPath === '/admin') {
      fetchAdminData();
    }
    if (currentPath === '/doctor' && doctorLoggedIn) {
      fetchDoctorPortalDashboard();
    }
  }, [currentPath, doctorLoggedIn]);

  const handleUpdateInventory = async (slotId) => {
    try {
      const stock = editStock[slotId];
      const price = editPrice[slotId];
      await apiService.updateInventory(slotId, stock, price);
      alert(`Slot ${slotId} updated successfully.`);
      fetchAdminData();
    } catch (err) {
      alert("Failed to update product details");
    }
  };

  // ==================================================
  // UI RENDER SUB-METHODS
  // ==================================================

  const renderWelcome = () => (
    <div className="flex-center" style={{ flexDirection: 'column', height: '100%', textAlign: 'center', gap: '20px' }}>
      <div style={{ fontSize: '4.5rem' }}>🏥</div>
      <h1 style={{ fontSize: '2.5rem', fontWeight: 800, color: 'var(--primary)', letterSpacing: '-0.5px' }}>
        {t('welcome_title')}
      </h1>
      <p style={{ fontSize: '1.2rem', color: 'var(--text-secondary)' }}>
        {t('welcome_subtitle')}
      </p>
      
      {!personDetected && showDemoPanel ? (
        <div className="glass-panel" style={{ width: '100%', maxWidth: '500px', padding: '20px', border: '1px solid rgba(239, 68, 68, 0.2)' }}>
          <div style={{ color: 'var(--danger)', fontWeight: 700, marginBottom: '10px', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px' }}>
            <span>⚠️</span> Standby Mode
          </div>
          <p style={{ fontSize: '0.9rem', color: 'var(--text-secondary)', marginBottom: '15px' }}>
            The machine is idle. To activate, simulate a person approaching the machine.
          </p>
          <button className="touch-btn touch-btn-primary glow-effect" onClick={() => handleToggleState('person_detected', personDetected)}>
            Simulate Person Detection Sensor
          </button>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '15px', marginTop: '10px' }}>
          <button className="touch-btn touch-btn-primary glow-effect" style={{ padding: '20px 40px', fontSize: '1.3rem' }} onClick={handleStart}>
            <span>👉</span> {t('start_button')}
          </button>
          
          <div style={{ display: 'flex', gap: '10px', justifyContent: 'center' }}>
            <button className="touch-btn touch-btn-secondary" style={{ padding: '8px 16px', fontSize: '0.9rem' }} onClick={() => { setLanguage('en'); setScreen('chat'); setChatHistory([{ sender: 'assistant', text: UI_TRANSLATIONS.en.welcome }]); }}>English</button>
            <button className="touch-btn touch-btn-secondary" style={{ padding: '8px 16px', fontSize: '0.9rem' }} onClick={() => { setLanguage('kn'); setScreen('chat'); setChatHistory([{ sender: 'assistant', text: UI_TRANSLATIONS.kn.welcome }]); }}>ಕನ್ನಡ</button>
            <button className="touch-btn touch-btn-secondary" style={{ padding: '8px 16px', fontSize: '0.9rem' }} onClick={() => { setLanguage('hi'); setScreen('chat'); setChatHistory([{ sender: 'assistant', text: UI_TRANSLATIONS.hi.welcome }]); }}>हिन्दी</button>
          </div>
        </div>
      )}

      <div style={{ display: 'flex', gap: '15px', color: 'var(--text-muted)', fontSize: '0.75rem', marginTop: '20px' }}>
        <span>🎙️ {t('voice_placeholder')}</span>
        <span>|</span>
        <span>📷 {t('camera_placeholder')}</span>
      </div>

      <div className="disclaimer-box" style={{ maxWidth: '600px' }}>
        <strong>{t('disclaimer_heading')}</strong>: {t('disclaimer_text')}
      </div>
    </div>
  );

  const renderLanguageSelection = () => (
    <div className="flex-center" style={{ flexDirection: 'column', height: '100%', gap: '30px' }}>
      <h2 style={{ fontSize: '2rem', fontWeight: 700 }}>{t('select_language_title')}</h2>
      <div style={{ display: 'flex', flexDirection: 'column', gap: '16px', width: '100%', maxWidth: '400px' }}>
        <button className="touch-btn touch-btn-secondary" style={{ padding: '20px', fontSize: '1.25rem' }} onClick={() => handleSelectLanguage('en')}>English</button>
        <button className="touch-btn touch-btn-secondary" style={{ padding: '20px', fontSize: '1.25rem' }} onClick={() => handleSelectLanguage('kn')}>ಕನ್ನಡ (Kannada)</button>
        <button className="touch-btn touch-btn-secondary" style={{ padding: '20px', fontSize: '1.25rem' }} onClick={() => handleSelectLanguage('hi')}>हिन्दी (Hindi)</button>
      </div>
    </div>
  );

  const renderChatbot = () => (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '15px' }}>
        <h2 style={{ fontSize: '1.5rem', fontWeight: 700 }}>{t('chat_title')}</h2>
        <span style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>Patient ID: <strong>{patientId}</strong></span>
      </div>

      <div className="chat-container">
        {chatHistory.map((chat, index) => (
          <div key={index} className={`chat-bubble ${chat.sender === 'user' ? 'chat-bubble-user' : 'chat-bubble-assistant'}`}>
            {chat.text}
          </div>
        ))}
        <div ref={chatBottomRef} />
      </div>

      <div style={{ margin: '15px 0 10px 0' }}>
        <span style={{ fontSize: '0.9rem', color: 'var(--text-secondary)', display: 'block', marginBottom: '8px' }}>
          {t('common_concerns')}:
        </span>
        <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
          {['fever', 'headache', 'cold', 'cough', 'body_pain', 'other'].map((concern) => (
            <button key={concern} className="touch-btn touch-btn-secondary" style={{ padding: '8px 14px', fontSize: '0.85rem' }}
                    onClick={() => handleSendChat(t(concern))}>
              {t(concern)}
            </button>
          ))}
        </div>
      </div>

      <div style={{ display: 'flex', gap: '10px', marginBottom: '15px' }}>
        <input 
          type="text" 
          placeholder={t('chat_input_placeholder')}
          value={chatInput}
          onChange={(e) => setChatInput(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && handleSendChat()}
          style={{
            flex: 1,
            background: 'rgba(15, 23, 42, 0.8)',
            border: '1px solid var(--panel-border)',
            borderRadius: '12px',
            color: '#fff',
            padding: '16px',
            fontSize: '1rem',
            outline: 'none'
          }}
        />
        <button className="touch-btn touch-btn-primary" onClick={() => handleSendChat()} style={{ padding: '16px 24px' }}>
          <span>➔</span>
        </button>
      </div>

      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '15px' }}>
        <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)', flex: 1 }}>
          ⚠️ {t('chat_safety_warning')}
        </span>
        <button 
          className="touch-btn touch-btn-primary glow-effect" 
          onClick={handleRequestDoctor}
          style={{ background: 'linear-gradient(135deg, var(--accent) 0%, #7c3aed 100%)', boxShadow: '0 4px 14px rgba(124, 58, 237, 0.35)' }}
        >
          🩺 {t('request_doctor_btn')}
        </button>
      </div>
    </div>
  );

  const renderSearchingDoctor = () => (
    <div className="flex-center" style={{ flexDirection: 'column', height: '100%', gap: '20px', textAlign: 'center' }}>
      <div className="coil-spinner" style={{ width: '80px', height: '80px', borderWidth: '8px', borderColor: 'var(--accent) transparent var(--accent) transparent' }}></div>
      <h2 style={{ fontSize: '2rem', fontWeight: 700, color: 'var(--accent)' }}>{t('finding_doctor')}</h2>
      <p style={{ maxWidth: '500px', color: 'var(--text-secondary)' }}>
        Finding currently available online verified doctors. Please standby...
      </p>
      <button className="touch-btn touch-btn-secondary" style={{ padding: '12px 24px', marginTop: '20px' }} onClick={handleReturnHome}>
        ✕ Cancel Consultation
      </button>
    </div>
  );

  const renderDoctorFound = () => (
    <div className="flex-center" style={{ flexDirection: 'column', height: '100%', gap: '20px', textAlign: 'center' }}>
      <div style={{ fontSize: '5rem' }}>🧑‍⚕️</div>
      <h2 style={{ fontSize: '2.2rem', fontWeight: 700, color: 'var(--success)' }}>{t('doctor_found')}</h2>
      <p style={{ fontSize: '1.2rem', color: '#fff' }}>
        <strong>{matchedDoctor?.name}</strong> {t('doctor_is_available')}
      </p>
      <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', width: '100%', maxWidth: '350px', marginTop: '10px' }}>
        <button className="touch-btn touch-btn-primary glow-effect" style={{ padding: '18px', fontSize: '1.2rem' }} onClick={handleStartVideoConsultation}>
          📹 {t('start_consultation_btn')}
        </button>
        <button className="touch-btn touch-btn-secondary" style={{ padding: '12px' }} onClick={handleReturnHome}>
          ✕ Cancel
        </button>
      </div>
    </div>
  );

  const renderVideoCall = () => (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px' }}>
        <h2 style={{ fontSize: '1.3rem', fontWeight: 700, color: 'var(--accent)', display: 'flex', alignItems: 'center', gap: '8px' }}>
          <span className="live-dot" style={{ width: '10px', height: '10px', borderRadius: '50%', background: '#ef4444', display: 'inline-block', animation: 'pulse 1.5s infinite' }}></span>
          {t('video_consultation_title')}
        </h2>
        <div className="glass-panel" style={{ padding: '4px 10px', fontSize: '0.85rem', color: '#fff', border: '1px solid var(--panel-border)' }}>
          Duration: <strong>{formatTimer(callDuration)}</strong>
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 340px', gap: '15px', flex: 1, minHeight: 0 }}>
        {/* Left Column: Face-to-face feeds */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', position: 'relative' }}>
          <div className="glass-panel" style={{ flex: 1, position: 'relative', overflow: 'hidden', borderRadius: '16px', background: '#090d16' }}>
            {remoteVideoSim ? (
              <canvas ref={remoteCanvasRef} width="640" height="480" style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}></canvas>
            ) : (
              <video ref={remoteVideoRef} autoPlay playsInline style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}></video>
            )}
            
            {/* Float PIP feed */}
            <div style={{ position: 'absolute', bottom: '15px', right: '15px', width: '130px', height: '100px', borderRadius: '8px', border: '2px solid var(--accent)', overflow: 'hidden', zIndex: 10, background: '#000' }}>
              {localVideoSim ? (
                <canvas ref={localCanvasRef} width="160" height="120" style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}></canvas>
              ) : (
                <video ref={localVideoRef} autoPlay muted playsInline style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}></video>
              )}
            </div>

            <div style={{ position: 'absolute', top: '15px', left: '15px', background: 'rgba(15,23,42,0.6)', padding: '6px 12px', borderRadius: '8px', fontSize: '0.85rem' }}>
              Speaking with: <strong>{matchedDoctor?.name}</strong>
            </div>
          </div>

          {/* Call Controls */}
          <div style={{ display: 'flex', gap: '10px', justifyContent: 'center', padding: '5px 0' }}>
            <button className={`touch-btn ${isMuted ? 'touch-btn-danger' : 'touch-btn-secondary'}`} style={{ borderRadius: '50%', width: '56px', height: '56px', padding: 0 }} onClick={handleToggleMute}>
              {isMuted ? '🎙️✕' : '🎙️'}
            </button>
            <button className={`touch-btn ${!isCameraOn ? 'touch-btn-danger' : 'touch-btn-secondary'}`} style={{ borderRadius: '50%', width: '56px', height: '56px', padding: 0 }} onClick={handleToggleCamera}>
              {isCameraOn ? '📹' : '📹✕'}
            </button>
            <button className="touch-btn touch-btn-danger" style={{ borderRadius: '12px', padding: '0 24px', fontWeight: 'bold' }} onClick={handleEndCall}>
              ❌ {t('end_consultation_btn')}
            </button>
          </div>
        </div>

        {/* Right Column: Call Text Chat */}
        <div className="glass-panel" style={{ display: 'flex', flexDirection: 'column', height: '100%', borderRadius: '16px', padding: '15px' }}>
          <h3 style={{ fontSize: '1rem', borderBottom: '1px solid var(--panel-border)', paddingBottom: '8px', marginBottom: '10px', fontWeight: 600 }}>Call Messages</h3>
          <div style={{ flex: 1, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '10px', marginBottom: '10px', paddingRight: '5px' }}>
            {chatLog.map((chat, idx) => (
              <div key={idx} style={{
                alignSelf: chat.sender === 'patient' ? 'flex-end' : (chat.sender === 'system' ? 'center' : 'flex-start'),
                background: chat.sender === 'patient' ? 'rgba(99, 102, 241, 0.25)' : (chat.sender === 'system' ? 'rgba(255,255,255,0.05)' : 'rgba(168, 85, 247, 0.2)'),
                padding: '8px 12px',
                borderRadius: '8px',
                maxWidth: '85%',
                fontSize: '0.85rem'
              }}>
                <span style={{ fontSize: '0.7rem', opacity: 0.6, display: 'block', marginBottom: '2px', fontWeight: 'bold' }}>
                  {chat.sender === 'patient' ? 'Me' : chat.sender.toUpperCase()}
                </span>
                {chat.text}
              </div>
            ))}
          </div>
          <div style={{ display: 'flex', gap: '8px' }}>
            <input 
              type="text" 
              placeholder="Type message..." 
              value={liveChatInput} 
              onChange={e => setLiveChatInput(e.target.value)}
              onKeyDown={e => e.key === 'Enter' && handleSendLiveChatMessage()}
              style={{ flex: 1, background: 'rgba(15,23,42,0.8)', border: '1px solid var(--panel-border)', borderRadius: '8px', padding: '10px', color: '#fff', fontSize: '0.85rem', outline: 'none' }}
            />
            <button className="touch-btn touch-btn-primary" style={{ padding: '10px 14px' }} onClick={handleSendLiveChatMessage}>➔</button>
          </div>
        </div>
      </div>
    </div>
  );

  const renderPrescription = () => (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', justifyContent: 'space-between' }}>
      <div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', color: 'var(--success)', marginBottom: '20px' }}>
          <span style={{ fontSize: '2rem' }}>📄</span>
          <h2 style={{ fontSize: '1.8rem', fontWeight: 700 }}>{t('prescription_title')}</h2>
        </div>

        <div className="glass-panel" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '20px' }}>
          <div>
            <span style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', display: 'block' }}>{t('doctor_label')}</span>
            <strong style={{ fontSize: '1.1rem' }}>{prescription?.doctor_name || matchedDoctor?.name || "Dr. Steve (Demo)"}</strong>
          </div>
          <div>
            <span style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', display: 'block' }}>{t('doctor_id_label')}</span>
            <strong style={{ fontSize: '1.1rem' }}>{prescription?.doctor_id || "steve"}</strong>
          </div>
          <div style={{ gridColumn: 'span 2' }}>
            <span style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', display: 'block' }}>Medicine / Product</span>
            <strong style={{ fontSize: '1.4rem', color: 'var(--secondary)' }}>{prescription?.medicine_name}</strong>
          </div>
          <div>
            <span style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', display: 'block' }}>{t('dosage_label')}</span>
            <strong>{prescription?.dosage}</strong>
          </div>
          <div>
            <span style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', display: 'block' }}>{t('duration_label')}</span>
            <strong>{prescription?.duration}</strong>
          </div>
          <div style={{ gridColumn: 'span 2' }}>
            <span style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', display: 'block' }}>{t('instructions_label')}</span>
            <p style={{ marginTop: '4px' }}>{prescription?.instructions}</p>
          </div>
        </div>
        
        <p style={{ color: 'var(--success)', fontSize: '0.9rem', marginTop: '15px', fontWeight: 'bold' }}>
          ✓ {t('verified_doctor_disclaimer')}
        </p>
      </div>

      <div style={{ display: 'flex', gap: '15px' }}>
        <button className="touch-btn touch-btn-secondary" style={{ flex: 1, padding: '18px' }} onClick={handleExplainPrescription}>
          💡 {t('explain_btn')}
        </button>
        <button className="touch-btn touch-btn-primary" style={{ flex: 1.5, padding: '18px' }} onClick={handleConfirmProduct}>
          {t('continue_btn')} ➔
        </button>
      </div>
    </div>
  );

  const renderExplanation = () => (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: '10px', color: 'var(--accent)', marginBottom: '15px' }}>
        <span style={{ fontSize: '2rem' }}>💡</span>
        <h2 style={{ fontSize: '1.8rem', fontWeight: 700 }}>{t('explanation_title')}</h2>
      </div>

      <div className="chat-container" style={{ flex: 1, marginBottom: '15px' }}>
        {chatHistory.map((chat, index) => (
          <div key={index} className={`chat-bubble ${chat.sender === 'user' ? 'chat-bubble-user' : 'chat-bubble-assistant'}`}>
            {chat.text}
          </div>
        ))}
        <div ref={chatBottomRef} />
      </div>

      <div style={{ display: 'flex', gap: '10px', marginBottom: '15px' }}>
        <input 
          type="text" 
          placeholder="Ask chatbot about this prescription..."
          value={chatInput}
          onChange={(e) => setChatInput(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && handleUserAskChatbotAboutPrescription()}
          style={{
            flex: 1,
            background: 'rgba(15, 23, 42, 0.8)',
            border: '1px solid var(--panel-border)',
            borderRadius: '12px',
            color: '#fff',
            padding: '16px',
            fontSize: '1rem',
            outline: 'none'
          }}
        />
        <button className="touch-btn touch-btn-primary" onClick={handleUserAskChatbotAboutPrescription} style={{ padding: '16px 24px' }}>
          <span>➔</span>
        </button>
      </div>

      <div style={{ display: 'flex', gap: '15px' }}>
        <button className="touch-btn touch-btn-secondary" style={{ flex: 1, padding: '18px' }} onClick={handleClarificationRequest}>
          ❓ {t('request_clarification_btn')}
        </button>
        <button className="touch-btn touch-btn-primary" style={{ flex: 1.5, padding: '18px' }} onClick={handleConfirmProduct}>
          {t('accept_proceed_btn')} ➔
        </button>
      </div>
    </div>
  );

  const renderConfirm = () => (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', justifyContent: 'space-between' }}>
      <div>
        <h2 style={{ fontSize: '1.8rem', fontWeight: 700, marginBottom: '20px' }}>{t('confirm_title')}</h2>
        
        <div className="glass-panel" style={{ display: 'flex', flexDirection: 'column', gap: '15px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', borderBottom: '1px solid rgba(255,255,255,0.05)', paddingBottom: '10px' }}>
            <span style={{ color: 'var(--text-secondary)' }}>Product:</span>
            <strong style={{ fontSize: '1.2rem' }}>{productName}</strong>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', borderBottom: '1px solid rgba(255,255,255,0.05)', paddingBottom: '10px' }}>
            <span style={{ color: 'var(--text-secondary)' }}>{t('slot_label')}:</span>
            <strong style={{ color: 'var(--primary)', fontSize: '1.2rem' }}>{slotId}</strong>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', borderBottom: '1px solid rgba(255,255,255,0.05)', paddingBottom: '10px' }}>
            <span style={{ color: 'var(--text-secondary)' }}>{t('price_label')}:</span>
            <strong style={{ color: 'var(--secondary)', fontSize: '1.25rem' }}>₹{price}</strong>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between' }}>
            <span style={{ color: 'var(--text-secondary)' }}>Status:</span>
            <span style={{ color: 'var(--success)', fontWeight: '600' }}>✓ {t('verified_label')}</span>
          </div>
        </div>
      </div>

      <button className="touch-btn touch-btn-primary" style={{ padding: '20px' }} onClick={handleProceedToPayment}>
        {t('pay_btn')} ➔
      </button>
    </div>
  );

  const renderPayment = () => (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', justifyContent: 'space-between', alignItems: 'center' }}>
      <h2 style={{ fontSize: '1.8rem', fontWeight: 700, alignSelf: 'flex-start' }}>{t('payment_title')}</h2>

      <div className="glass-panel flex-center" style={{ flexDirection: 'column', gap: '20px', width: '100%', maxWidth: '450px', padding: '30px' }}>
        <span style={{ fontSize: '0.9rem', color: 'var(--text-secondary)' }}>{t('order_id_label')}: <strong>{orderId}</strong></span>
        
        <div style={{ textAlign: 'center' }}>
          <span style={{ fontSize: '1rem', color: 'var(--text-secondary)' }}>{t('amount_label')}</span>
          <h1 style={{ fontSize: '3rem', color: 'var(--secondary)', fontWeight: 800 }}>₹{price}</h1>
        </div>

        {!simulatedUPIActive ? (
          <button className="touch-btn touch-btn-secondary" style={{ width: '100%' }} onClick={() => setSimulatedUPIActive(true)}>
            📱 {t('simulate_upi_btn')}
          </button>
        ) : (
          <div className="flex-center" style={{ flexDirection: 'column', gap: '15px' }}>
            <div style={{ background: '#fff', padding: '15px', borderRadius: '12px', border: '4px solid var(--primary)' }}>
              <svg width="150" height="150" viewBox="0 0 29 29" style={{ display: 'block' }}>
                <path d="M0 0h9v9H0zm1 1v7h7V1zm2 2h3v3H3zm-5 6h9v9H0zm1 1v7h7V1zm2 2h3v3H3zm11-13h9v9h-9zm1 1v7h7V1zm2 2h3v3H3zm-3 8h2v2h-2zm2 2h2v2h-2zm-2 2h2v2h-2zm4-4h2v2h-2zm2 2h2v2h-2zm-2 2h2v2h-2zm4-8h2v2h-2zm0 4h2v2h-2zm0 4h2v2h-2zm2-6h2v2h-2zm0 4h2v2h-2zm0 4h2v2h-2z" fill="#0f172a"/>
              </svg>
            </div>
            <span style={{ fontSize: '0.85rem', color: 'var(--primary)', fontWeight: 600 }}>Simulated UPI QR Active.</span>
          </div>
        )}
      </div>

      <div style={{ display: 'flex', gap: '15px', width: '100%' }}>
        <button className="touch-btn touch-btn-danger" style={{ flex: 1 }} onClick={handleReturnHome}>
          ✕ {t('cancel_btn')}
        </button>
        <button className="touch-btn touch-btn-primary glow-effect" style={{ flex: 1.5 }} onClick={handleSimulatePaymentSuccess}>
          ✓ Verify Payment & Dispense
        </button>
      </div>
    </div>
  );

  const renderDispensing = () => {
    const steps = [
      t('step1'),
      t('step2'),
      t('step3'),
      t('step4'),
      t('step5'),
      t('step6')
    ];
    
    return (
      <div className="flex-center" style={{ flexDirection: 'column', height: '100%', gap: '30px', textAlign: 'center' }}>
        <h2 style={{ fontSize: '2rem', fontWeight: 700 }}>{t('dispensing_title')}</h2>
        
        <div className="dispenser-visualizer glow-effect" style={{ width: '100%', maxWidth: '500px' }}>
          {dispenseStep < 6 ? (
            <div className="coil-spinner"></div>
          ) : (
            <div style={{ fontSize: '4rem', color: 'var(--success)' }}>📦</div>
          )}
          <span style={{ position: 'absolute', bottom: '15px', right: '15px', fontSize: '0.75rem', color: 'var(--text-muted)' }}>
            ⚙️ {t('hardware_status_sim')}
          </span>
        </div>

        <div style={{ width: '100%', maxWidth: '500px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
          {steps.map((text, idx) => {
            const stepNum = idx + 1;
            let statusClass = "text-muted";
            let icon = "○";
            if (dispenseStep > stepNum) {
              statusClass = "text-success";
              icon = "✓";
            } else if (dispenseStep === stepNum) {
              statusClass = "text-primary font-bold";
              icon = "●";
            }
            return (
              <div key={idx} style={{ display: 'flex', gap: '12px', alignItems: 'center', fontSize: '1.05rem', textAlign: 'left', opacity: dispenseStep >= stepNum ? 1 : 0.4 }}>
                <span style={{ color: dispenseStep >= stepNum ? 'var(--primary)' : 'var(--text-muted)' }}>{icon}</span>
                <span>{text}</span>
              </div>
            );
          })}
        </div>
      </div>
    );
  };

  const renderCompletion = () => (
    <div className="flex-center" style={{ flexDirection: 'column', height: '100%', gap: '20px', textAlign: 'center' }}>
      <div style={{ fontSize: '5rem', color: 'var(--success)' }}>🎉</div>
      <h2 style={{ fontSize: '2.2rem', fontWeight: 700, color: 'var(--success)' }}>{t('completion_title')}</h2>
      
      <div className="glass-panel" style={{ width: '100%', maxWidth: '500px', textAlign: 'left' }}>
        <h3 style={{ fontSize: '1.1rem', borderBottom: '1px solid rgba(255,255,255,0.08)', paddingBottom: '8px', marginBottom: '12px', fontWeight: 600 }}>
          {t('summary_title')}
        </h3>
        <p style={{ marginBottom: '6px' }}>{t('order_id_label')}: <strong>{orderId}</strong></p>
        <p style={{ marginBottom: '6px' }}>Product: <strong>{productName}</strong></p>
        <p style={{ marginBottom: '6px' }}>{t('slot_label')}: <strong>{slotId}</strong></p>
        <p style={{ marginBottom: '6px' }}>{t('price_label')}: <strong>₹{price}</strong></p>
        <p style={{ marginBottom: '6px' }}>Dispensing Status: <strong style={{ color: 'var(--success)' }}>{t('status_dispensed')}</strong></p>
      </div>

      <button className="touch-btn touch-btn-primary glow-effect" style={{ padding: '18px 36px' }} onClick={handleReturnHome}>
        {t('return_home')}
      </button>
    </div>
  );

  // ==================================================
  // DOCTOR RENDER PORTAL
  // ==================================================

  const renderDoctorPortal = () => {
    if (!doctorLoggedIn) {
      return (
        <div className="flex-center" style={{ height: '80vh' }}>
          <form onSubmit={handleDoctorLogin} className="glass-panel" style={{ width: '100%', maxWidth: '400px', display: 'flex', flexDirection: 'column', gap: '15px' }}>
            <h2 style={{ fontSize: '1.5rem', fontWeight: 700, color: 'var(--accent)' }}>👨‍⚕️ Doctor Portal Access</h2>
            <p style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>Sign in with your verified credentials.</p>
            
            <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
              <label style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>Doctor Username:</label>
              <input type="text" value={docUsername} onChange={(e) => setDocUsername(e.target.value)} placeholder="e.g. steve" required
                     style={{ background: 'rgba(15,23,42,0.8)', border: '1px solid var(--panel-border)', padding: '10px', color: '#fff', borderRadius: '8px' }}/>
            </div>
            
            <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
              <label style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>Password:</label>
              <input type="password" value={docPassword} onChange={(e) => setDocPassword(e.target.value)} placeholder="••••••••" required
                     style={{ background: 'rgba(15,23,42,0.8)', border: '1px solid var(--panel-border)', padding: '10px', color: '#fff', borderRadius: '8px' }}/>
            </div>

            {docLoginError && <p style={{ color: 'var(--danger)', fontSize: '0.85rem' }}>{docLoginError}</p>}
            
            <button className="touch-btn touch-btn-primary" type="submit" style={{ background: 'var(--accent)' }}>Login</button>
            <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)', textAlign: 'center' }}>Demo accounts: steve / steve123  or  jane / jane123</span>
          </form>
        </div>
      );
    }

    // Active Consultation video-call interface
    if (activeConsultation) {
      return (
        <div style={{ display: 'flex', flexDirection: 'column', height: '100%', gap: '15px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid var(--panel-border)', paddingBottom: '10px' }}>
            <h3 style={{ fontSize: '1.2rem', color: 'var(--accent)', fontWeight: 700 }}>
              🔴 Consultation Session: {activeConsultation.consultation_id}
            </h3>
            <div style={{ display: 'flex', gap: '15px' }}>
              <span className="glass-panel" style={{ padding: '4px 10px', fontSize: '0.85rem' }}>
                Timer: <strong>{formatTimer(callDuration)}</strong>
              </span>
              <span className="glass-panel" style={{ padding: '4px 10px', fontSize: '0.85rem' }}>
                Selected Language: <strong>{activeConsultation.language.toUpperCase()}</strong>
              </span>
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 400px', gap: '15px', flex: 1, minHeight: 0 }}>
            {/* Left: Video streams and Call actions */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              <div className="glass-panel" style={{ flex: 1, position: 'relative', overflow: 'hidden', background: '#090d16', borderRadius: '16px' }}>
                {remoteVideoSim ? (
                  <canvas ref={remoteCanvasRef} width="640" height="480" style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}></canvas>
                ) : (
                  <video ref={remoteVideoRef} autoPlay playsInline style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}></video>
                )}

                <div style={{ position: 'absolute', bottom: '15px', right: '15px', width: '130px', height: '100px', borderRadius: '8px', border: '2px solid var(--accent)', overflow: 'hidden', zIndex: 10, background: '#000' }}>
                  {localVideoSim ? (
                    <canvas ref={localCanvasRef} width="160" height="120" style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}></canvas>
                  ) : (
                    <video ref={localVideoRef} autoPlay muted playsInline style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}></video>
                  )}
                </div>

                <div style={{ position: 'absolute', top: '15px', left: '15px', background: 'rgba(15,23,42,0.6)', padding: '6px 12px', borderRadius: '8px', fontSize: '0.85rem' }}>
                  Patient: <strong>{activeConsultation.patient_id}</strong>
                </div>
              </div>

              <div style={{ display: 'flex', gap: '10px', justifyContent: 'center' }}>
                <button className={`touch-btn ${isMuted ? 'touch-btn-danger' : 'touch-btn-secondary'}`} style={{ borderRadius: '50%', width: '50px', height: '50px', padding: 0 }} onClick={handleToggleMute}>
                  {isMuted ? '🎙️✕' : '🎙️'}
                </button>
                <button className={`touch-btn ${!isCameraOn ? 'touch-btn-danger' : 'touch-btn-secondary'}`} style={{ borderRadius: '50%', width: '50px', height: '50px', padding: 0 }} onClick={handleToggleCamera}>
                  {isCameraOn ? '📹' : '📹✕'}
                </button>
                <button className="touch-btn touch-btn-danger" style={{ fontWeight: 'bold' }} onClick={handleDoctorEndCall}>
                  ❌ End Consultation Call
                </button>
              </div>

              {/* Real-time live Chat */}
              <div className="glass-panel" style={{ display: 'flex', flexDirection: 'column', height: '180px', padding: '10px' }}>
                <div style={{ flex: 1, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '8px', marginBottom: '8px' }}>
                  {chatLog.map((chat, idx) => (
                    <div key={idx} style={{
                      alignSelf: chat.sender === 'doctor' ? 'flex-end' : (chat.sender === 'system' ? 'center' : 'flex-start'),
                      background: chat.sender === 'doctor' ? 'rgba(168, 85, 247, 0.25)' : (chat.sender === 'system' ? 'rgba(255,255,255,0.05)' : 'rgba(99, 102, 241, 0.2)'),
                      padding: '6px 10px',
                      borderRadius: '8px',
                      maxWidth: '80%',
                      fontSize: '0.8rem'
                    }}>
                      <strong style={{ display: 'block', fontSize: '0.65rem', opacity: 0.6 }}>{chat.sender === 'doctor' ? 'Me' : chat.sender.toUpperCase()}</strong>
                      {chat.text}
                    </div>
                  ))}
                </div>
                <div style={{ display: 'flex', gap: '8px' }}>
                  <input type="text" placeholder="Type message..." value={liveChatInput} onChange={e => setLiveChatInput(e.target.value)}
                         onKeyDown={e => e.key === 'Enter' && handleSendDoctorLiveChatMessage()}
                         style={{ flex: 1, background: 'rgba(15,23,42,0.8)', border: '1px solid var(--panel-border)', borderRadius: '6px', padding: '8px', color: '#fff', fontSize: '0.8rem' }}/>
                  <button className="touch-btn touch-btn-primary" style={{ padding: '8px 12px' }} onClick={handleSendDoctorLiveChatMessage}>➔</button>
                </div>
              </div>
            </div>

            {/* Right: Symptoms checklist, scratchpad and Prescription form */}
            <div className="glass-panel" style={{ display: 'flex', flexDirection: 'column', gap: '12px', overflowY: 'auto', padding: '15px' }}>
              <div>
                <h4 style={{ fontSize: '0.9rem', color: 'var(--text-secondary)', fontWeight: 600 }}>Reported Symptoms:</h4>
                <p style={{ background: 'rgba(255,255,255,0.05)', padding: '10px', borderRadius: '8px', color: 'var(--primary)', marginTop: '4px', fontSize: '0.95rem' }}>
                  {activeConsultation.symptoms_summary}
                </p>
              </div>

              <div>
                <h4 style={{ fontSize: '0.9rem', color: 'var(--text-secondary)', fontWeight: 600 }}>Clinical Notes Scratchpad:</h4>
                <textarea rows="2" placeholder="Write clinical notes here..." value={consultationNotes} onChange={e => setConsultationNotes(e.target.value)}
                          style={{ width: '100%', background: 'rgba(15,23,42,0.8)', border: '1px solid var(--panel-border)', borderRadius: '8px', color: '#fff', padding: '8px', fontSize: '0.85rem', resize: 'none', marginTop: '4px' }}/>
              </div>

              <div style={{ borderTop: '1px solid var(--panel-border)', paddingTop: '10px' }}>
                <h3 style={{ fontSize: '1rem', color: 'var(--accent)', fontWeight: 700, marginBottom: '10px' }}>Formulate Prescription</h3>
                
                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                    <label style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>Diagnosis:</label>
                    <input type="text" value={diagnosis} onChange={e => setDiagnosis(e.target.value)}
                           style={{ background: 'rgba(15,23,42,0.8)', border: '1px solid var(--panel-border)', padding: '8px', color: '#fff', borderRadius: '6px', fontSize: '0.85rem' }}/>
                  </div>

                  <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                    <label style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>Medicine / Product Slot:</label>
                    <select value={selectedMedicine} onChange={e => setSelectedMedicine(e.target.value)}
                            style={{ background: 'rgba(15,23,42,0.8)', border: '1px solid var(--panel-border)', padding: '8px', color: '#fff', borderRadius: '6px', fontSize: '0.85rem' }}>
                      <option value="Paracetamol 500mg">Paracetamol 500mg (Slot A01)</option>
                      <option value="Ibuprofen 400mg">Ibuprofen 400mg (Slot A02)</option>
                      <option value="Cough Syrup 100ml">Cough Syrup 100ml (Slot A03)</option>
                      <option value="Antacid Tablets">Antacid Tablets (Slot A04)</option>
                      <option value="First Aid Bandage Kit">First Aid Bandage Kit (Slot A05)</option>
                    </select>
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                      <label style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>Dosage:</label>
                      <input type="text" value={dosage} onChange={e => setDosage(e.target.value)}
                             style={{ background: 'rgba(15,23,42,0.8)', border: '1px solid var(--panel-border)', padding: '8px', color: '#fff', borderRadius: '6px', fontSize: '0.85rem' }}/>
                    </div>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                      <label style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>Frequency:</label>
                      <input type="text" value={frequency} onChange={e => setFrequency(e.target.value)}
                             style={{ background: 'rgba(15,23,42,0.8)', border: '1px solid var(--panel-border)', padding: '8px', color: '#fff', borderRadius: '6px', fontSize: '0.85rem' }}/>
                    </div>
                  </div>

                  <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                    <label style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>Duration:</label>
                    <input type="text" value={duration} onChange={e => setDuration(e.target.value)}
                           style={{ background: 'rgba(15,23,42,0.8)', border: '1px solid var(--panel-border)', padding: '8px', color: '#fff', borderRadius: '6px', fontSize: '0.85rem' }}/>
                  </div>

                  <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                    <label style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>Instructions:</label>
                    <textarea rows="2" value={instructions} onChange={e => setInstructions(e.target.value)}
                              style={{ width: '100%', background: 'rgba(15,23,42,0.8)', border: '1px solid var(--panel-border)', borderRadius: '6px', color: '#fff', padding: '8px', fontSize: '0.85rem', resize: 'none' }}/>
                  </div>
                </div>

                <button className="touch-btn touch-btn-primary" onClick={handleDoctorSubmitPrescription}
                        style={{ width: '100%', marginTop: '12px', background: 'linear-gradient(135deg, var(--accent) 0%, #7c3aed 100%)', padding: '12px' }}>
                  ✓ Submit Prescription & Conclude
                </button>
              </div>
            </div>
          </div>
        </div>
      );
    }

    // Doctor Dashboard home (list queue)
    return (
      <div style={{ display: 'grid', gridTemplateColumns: '280px 1fr', gap: '20px', height: '100%' }}>
        {/* Left column: profile and status */}
        <div className="glass-panel" style={{ display: 'flex', flexDirection: 'column', gap: '20px', padding: '15px' }}>
          <div>
            <h3 style={{ fontSize: '1.25rem', color: 'var(--accent)', fontWeight: 700 }}>{currentDoctor.name}</h3>
            <span style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', display: 'block' }}>{currentDoctor.specialization}</span>
            <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)', display: 'block', marginTop: '2px' }}>{currentDoctor.professional_credentials}</span>
          </div>

          <div style={{ borderTop: '1px solid var(--panel-border)', paddingTop: '15px' }}>
            <span style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', display: 'block', marginBottom: '8px' }}>Availability Status:</span>
            <div style={{ display: 'flex', gap: '10px', alignItems: 'center' }}>
              <span className={`live-dot ${currentDoctor.online_status === 'ONLINE' ? 'bg-success' : 'bg-danger'}`} 
                    style={{ width: '10px', height: '10px', borderRadius: '50%', background: currentDoctor.online_status === 'ONLINE' ? 'var(--success)' : 'var(--danger)', display: 'inline-block' }}></span>
              <strong>{currentDoctor.online_status}</strong>
            </div>

            <button className="touch-btn touch-btn-secondary" style={{ width: '100%', marginTop: '10px', padding: '8px 12px', fontSize: '0.85rem' }}
                    onClick={() => handleToggleOnlineStatus(currentDoctor.online_status, currentDoctor.availability_status)}>
              Toggle Online State
            </button>
          </div>

          <div className="disclaimer-box" style={{ background: 'rgba(168,85,247,0.05)', borderColor: 'rgba(168,85,247,0.15)', color: 'var(--text-muted)' }}>
            <strong>Demo Portal Mode</strong>. Practice ethical medicine guidelines. Only verified doctors can receive queues.
          </div>
        </div>

        {/* Right column: Patient requests list */}
        <div className="glass-panel" style={{ display: 'flex', flexDirection: 'column', gap: '15px', padding: '20px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid var(--panel-border)', paddingBottom: '10px' }}>
            <h3 style={{ fontSize: '1.2rem', fontWeight: 700 }}>Incoming Patient Queue</h3>
            <button className="touch-btn touch-btn-secondary" style={{ padding: '6px 12px', fontSize: '0.8rem' }} onClick={fetchDoctorPortalDashboard}>
              🔄 Refresh List
            </button>
          </div>

          <div style={{ flex: 1, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '12px' }}>
            {doctorRequests.length === 0 ? (
              <div className="flex-center" style={{ height: '200px', color: 'var(--text-muted)' }}>
                No active consultation requests found in queue.
              </div>
            ) : (
              doctorRequests.map(req => (
                <div key={req.consultation_id} className="glass-panel" 
                     style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '15px', border: '1px solid var(--panel-border)' }}>
                  <div>
                    <div style={{ display: 'flex', gap: '10px', alignItems: 'center' }}>
                      <strong style={{ fontSize: '1.1rem', color: 'var(--primary)' }}>{req.patient_id}</strong>
                      <span style={{ fontSize: '0.75rem', background: 'rgba(6, 182, 212, 0.1)', color: 'var(--primary)', padding: '2px 8px', borderRadius: '12px', fontWeight: 'bold' }}>
                        {req.language.toUpperCase()}
                      </span>
                    </div>
                    <p style={{ fontSize: '0.9rem', color: '#fff', marginTop: '6px' }}>
                      Symptoms: <strong>{req.symptoms_summary}</strong>
                    </p>
                  </div>
                  <button className="touch-btn touch-btn-primary glow-effect" style={{ background: 'linear-gradient(135deg, var(--accent) 0%, #7c3aed 100%)' }}
                          onClick={() => handleDoctorAcceptConsultation(req)}>
                    📹 Accept Consultation
                  </button>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    );
  };

  // ==================================================
  // ADMIN PANEL
  // ==================================================

  const renderAdminDashboard = () => (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '20px', height: '100%', overflowY: 'auto' }}>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '20px' }}>
        {/* Inventory Control */}
        <div className="glass-panel" style={{ display: 'flex', flexDirection: 'column', gap: '15px' }}>
          <h3 style={{ fontSize: '1.2rem', fontWeight: 700, borderBottom: '1px solid rgba(255,255,255,0.08)', paddingBottom: '8px' }}>Slot Inventory Control</h3>
          
          <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
            {adminProducts.map((p) => (
              <div key={p.slot_id} style={{ display: 'grid', gridTemplateColumns: '60px 140px 100px 100px 1fr', alignItems: 'center', gap: '10px', paddingBottom: '8px', borderBottom: '1px solid rgba(255,255,255,0.03)' }}>
                <strong style={{ color: 'var(--primary)' }}>{p.slot_id}</strong>
                <span style={{ fontSize: '0.9rem', textOverflow: 'ellipsis', overflow: 'hidden', whiteSpace: 'nowrap' }}>{p.name}</span>
                
                <div>
                  <input type="number" value={editStock[p.slot_id] || 0}
                         onChange={(e) => setEditStock({ ...editStock, [p.slot_id]: Number(e.target.value) })}
                         style={{ width: '70px', background: 'rgba(0,0,0,0.4)', border: '1px solid var(--panel-border)', padding: '5px', color: '#fff', borderRadius: '4px' }}/>
                  <span style={{ fontSize: '0.75rem', display: 'block', color: 'var(--text-muted)' }}>Stock</span>
                </div>

                <div>
                  <input type="number" value={editPrice[p.slot_id] || 0}
                         onChange={(e) => setEditPrice({ ...editPrice, [p.slot_id]: Number(e.target.value) })}
                         style={{ width: '70px', background: 'rgba(0,0,0,0.4)', border: '1px solid var(--panel-border)', padding: '5px', color: '#fff', borderRadius: '4px' }}/>
                  <span style={{ fontSize: '0.75rem', display: 'block', color: 'var(--text-muted)' }}>Price (₹)</span>
                </div>

                <button className="touch-btn touch-btn-primary" style={{ padding: '6px 12px', fontSize: '0.8rem', alignSelf: 'center' }}
                        onClick={() => handleUpdateInventory(p.slot_id)}>
                  Save
                </button>
              </div>
            ))}
          </div>
        </div>

        {/* System Health */}
        <div className="glass-panel" style={{ display: 'flex', flexDirection: 'column', gap: '15px' }}>
          <h3 style={{ fontSize: '1.2rem', fontWeight: 700, borderBottom: '1px solid rgba(255,255,255,0.08)', paddingBottom: '8px' }}>System Diagnostics</h3>
          {systemHealth && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', fontSize: '0.9rem' }}>
              <div>Hardware connection: <strong style={{ color: 'var(--success)' }}>{systemHealth.hardware.status}</strong></div>
              <div>Connection Type: <strong>{systemHealth.hardware.connection_type}</strong></div>
              <div>Motor System: <strong>{systemHealth.hardware.motors}</strong></div>
              <div>Drop Sensor Status: <strong>{systemHealth.sensors.drop_sensor_active ? 'ACTIVE' : 'INACTIVE'}</strong></div>
              <div>Proximity Detector: <strong>{systemHealth.sensors.proximity_detected ? 'OBJECT_DETECTED' : 'STANDBY'}</strong></div>
              <div>Door Status: <strong>{systemHealth.sensors.door_locked ? 'LOCKED' : 'OPEN'}</strong></div>
            </div>
          )}
        </div>
      </div>

      {/* Transaction Log */}
      <div className="glass-panel">
        <h3 style={{ fontSize: '1.2rem', fontWeight: 700, borderBottom: '1px solid rgba(255,255,255,0.08)', paddingBottom: '8px', marginBottom: '12px' }}>Vending Transaction Audits</h3>
        <div style={{ maxHeight: '200px', overflowY: 'auto' }}>
          <table style={{ width: '100%', textAlign: 'left', fontSize: '0.85rem', borderCollapse: 'collapse' }}>
            <thead>
              <tr style={{ borderBottom: '1px solid rgba(255,255,255,0.08)', color: 'var(--text-secondary)' }}>
                <th style={{ padding: '8px' }}>Order ID</th>
                <th style={{ padding: '8px' }}>Product</th>
                <th style={{ padding: '8px' }}>Price</th>
                <th style={{ padding: '8px' }}>Payment</th>
                <th style={{ padding: '8px' }}>Dispense</th>
                <th style={{ padding: '8px' }}>Timestamp</th>
              </tr>
            </thead>
            <tbody>
              {adminTransactions.map((tx) => (
                <tr key={tx.id} style={{ borderBottom: '1px solid rgba(255,255,255,0.02)' }}>
                  <td style={{ padding: '8px' }}><strong>{tx.order_id}</strong></td>
                  <td style={{ padding: '8px' }}>{tx.product_name}</td>
                  <td style={{ padding: '8px' }}>₹{tx.price}</td>
                  <td style={{ padding: '8px' }}><span style={{ color: tx.payment_status === 'SUCCESS' ? 'var(--success)' : 'var(--warning)', fontWeight: 600 }}>{tx.payment_status}</span></td>
                  <td style={{ padding: '8px' }}><span style={{ color: tx.dispense_status === 'SUCCESS' ? 'var(--success)' : 'var(--warning)', fontWeight: 600 }}>{tx.dispense_status}</span></td>
                  <td style={{ padding: '8px', color: 'var(--text-muted)' }}>{tx.created_at}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );

  return (
    <div style={{ position: 'relative', width: '100%', display: 'flex', justifyContent: 'center' }}>
      
      <div className="vending-cabinet">
        <header className="machine-header">
          <div className="brand" onClick={() => { handleReturnHome(); navigateTo('/'); }} style={{ cursor: 'pointer' }}>
            {currentPath === '/' && (
              <><span>🏥</span> AI Health Vending <span>Assistant</span></>
            )}
            {currentPath === '/doctor' && (
              <><span style={{ marginRight: '5px' }}>👨‍⚕️</span> Doctor Telemedicine Portal</>
            )}
            {currentPath === '/admin' && (
              <><span style={{ marginRight: '5px' }}>⚙️</span> Admin Dashboard</>
            )}
          </div>

          <div style={{ display: 'flex', gap: '15px', alignItems: 'center' }}>
            {currentPath === '/' && (
              <div className="machine-status-badge">
                <span style={{ width: '8px', height: '8px', borderRadius: '50%', background: 'var(--success)', display: 'inline-block' }}></span>
                Touchscreen Mode Active
              </div>
            )}
            {currentPath === '/doctor' && (
              <div className="machine-status-badge" style={{ background: 'rgba(168, 85, 247, 0.1)', color: 'var(--accent)', borderColor: 'rgba(168, 85, 247, 0.2)' }}>
                <span style={{ width: '8px', height: '8px', borderRadius: '50%', background: 'var(--accent)', display: 'inline-block' }}></span>
                Clinical Session Active
              </div>
            )}
            {currentPath === '/admin' && (
              <div className="machine-status-badge" style={{ background: 'rgba(6, 182, 212, 0.1)', color: 'var(--primary)', borderColor: 'rgba(6, 182, 212, 0.2)' }}>
                <span style={{ width: '8px', height: '8px', borderRadius: '50%', background: 'var(--primary)', display: 'inline-block' }}></span>
                Admin Security Level
              </div>
            )}
            
            {showDemoPanel && (
              <div style={{ display: 'flex', gap: '8px' }}>
                <button onClick={() => navigateTo('/')} className={`touch-btn ${currentPath === '/' ? 'touch-btn-primary' : 'touch-btn-secondary'}`} style={{ padding: '6px 12px', fontSize: '0.85rem' }}>
                  Machine UI
                </button>
                <button onClick={() => navigateTo('/doctor')} className={`touch-btn ${currentPath === '/doctor' ? 'touch-btn-primary' : 'touch-btn-secondary'}`} style={{ padding: '6px 12px', fontSize: '0.85rem' }}>
                  Doctor Portal
                </button>
                <button onClick={() => navigateTo('/admin')} className={`touch-btn ${currentPath === '/admin' ? 'touch-btn-primary' : 'touch-btn-secondary'}`} style={{ padding: '6px 12px', fontSize: '0.85rem' }}>
                  Admin Panel
                </button>
              </div>
            )}
          </div>
        </header>

        <main className="machine-screen">
          {currentPath === '/' && (
            <>
              {screen === 'welcome' && renderWelcome()}
              {screen === 'language' && renderLanguageSelection()}
              {screen === 'chat' && renderChatbot()}
              {screen === 'searching' && renderSearchingDoctor()}
              {screen === 'doctor_found' && renderDoctorFound()}
              {screen === 'video_call' && renderVideoCall()}
              {screen === 'prescription' && renderPrescription()}
              {screen === 'explanation' && renderExplanation()}
              {screen === 'confirm' && renderConfirm()}
              {screen === 'payment' && renderPayment()}
              {screen === 'dispensing' && renderDispensing()}
              {screen === 'completion' && renderCompletion()}
            </>
          )}

          {currentPath === '/doctor' && renderDoctorPortal()}
          {currentPath === '/admin' && renderAdminDashboard()}
        </main>
      </div>

      {showDemoPanel && (
        <div className="demo-control-panel">
          <div className="demo-control-header">
            <span>⚙️ Developer Control Panel</span>
            <button style={{ background: 'none', border: 'none', color: '#fff', fontSize: '1rem', cursor: 'pointer' }} onClick={() => setShowDemoPanel(false)}>✕</button>
          </div>
          
          <div className="demo-toggle-row">
            <span>Person Detected:</span>
            <button className={`touch-btn ${personDetected ? 'touch-btn-primary' : 'touch-btn-secondary'}`} style={{ padding: '4px 8px', fontSize: '0.75rem' }}
                    onClick={() => handleToggleState('person_detected', personDetected)}>
              {personDetected ? 'DETECTED' : 'STANDBY'}
            </button>
          </div>

          <div className="demo-toggle-row">
            <span>Doctor Status:</span>
            <button className={`touch-btn ${doctorOnline ? 'touch-btn-primary' : 'touch-btn-secondary'}`} style={{ padding: '4px 8px', fontSize: '0.75rem' }}
                    onClick={() => handleToggleState('doctor_online', doctorOnline)}>
              {doctorOnline ? 'ONLINE' : 'OFFLINE'}
            </button>
          </div>

          <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', borderTop: '1px solid rgba(255,255,255,0.08)', paddingTop: '8px', marginTop: '8px' }}>
            <p><strong>Demo Telemedicine Workflow Steps:</strong></p>
            <ol style={{ paddingLeft: '15px', marginTop: '4px', display: 'flex', flexDirection: 'column', gap: '3px' }}>
              <li>Visit the <strong>Doctor Portal</strong> `/doctor` in a separate tab/window.</li>
              <li>Log in with <code>steve</code> / <code>steve123</code>. Ensure status is toggled <strong>Online</strong>.</li>
              <li>On the <strong>Machine UI</strong> `/` tab, describe symptoms and click <strong>Request Doctor Consultation</strong>.</li>
              <li>Matchmaking connects you to Dr. Steve. Accept incoming request on the doctor's tab.</li>
              <li>Join consultation, test real-time video/audio, notes scratchpad, and submit structured prescription.</li>
              <li>Review clinical prescription explanation, accept, verify simulated payment, and dispense medicine!</li>
            </ol>
          </div>
        </div>
      )}

      {/* Show small cog only when NOT on patient home '/' screen to preserve touchscreen boundary */}
      {currentPath !== '/' && !showDemoPanel && (
        <button onClick={() => setShowDemoPanel(true)}
                style={{
                  position: 'absolute',
                  top: '15px',
                  right: '15px',
                  background: 'var(--accent)',
                  color: '#fff',
                  border: 'none',
                  borderRadius: '50%',
                  width: '32px',
                  height: '32px',
                  cursor: 'pointer',
                  fontWeight: 'bold',
                  zIndex: 200
                }}>
          ⚙️
        </button>
      )}
    </div>
  );
}

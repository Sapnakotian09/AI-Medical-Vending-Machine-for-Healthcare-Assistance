import React, { useState, useEffect, useRef } from 'react';
import { UI_TRANSLATIONS } from './translations/dictionary';
import { apiService } from './services/api';

export default function App() {
  const [currentPath, setCurrentPath] = useState(window.location.pathname);
  const [screen, setScreen] = useState('opening'); // opening (3s splash), welcome (interactive home), language, chat, searching, doctor_found, video_call, prescription, explanation, confirm, payment, dispensing, completion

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
  const [razorpayOrderId, setRazorpayOrderId] = useState('');
  const [razorpayKeyId, setRazorpayKeyId] = useState('');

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
  const [isChatLoading, setIsChatLoading] = useState(false);
  const [isEmergencyDetected, setIsEmergencyDetected] = useState(false);
  const [symptomSummaryText, setSymptomSummaryText] = useState(null);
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
  const [isRemoteCameraOn, setIsRemoteCameraOn] = useState(true);
  const [isRemoteMuted, setIsRemoteMuted] = useState(false);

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

  // 3-second automatic transition from the initial opening screen to the interactive home page
  useEffect(() => {
    if (screen === 'opening') {
      const timer = setTimeout(() => {
        setScreen('welcome');
      }, 3000);
      return () => clearTimeout(timer);
    }
  }, [screen]);

  // Secret Exit Passphrase Listener (Typing "exit" or "exit123" on laptop keyboard exits kiosk)
  const [exitNotification, setExitNotification] = useState(false);
  const [showExitModal, setShowExitModal] = useState(false);
  const [exitPasswordInput, setExitPasswordInput] = useState('');
  const [exitError, setExitError] = useState('');
  const secretBufferRef = useRef('');

  const handleExitPasswordSubmit = (e) => {
    if (e) e.preventDefault();
    const clean = exitPasswordInput.trim().toLowerCase();
    if (clean === '1234' || clean === 'exit' || clean === 'exit123' || clean === 'admin' || clean === 'admin123') {
      setExitError('');
      setExitNotification(true);
      setShowExitModal(false);
      setExitPasswordInput('');
      try {
        if (document.exitFullscreen) document.exitFullscreen().catch(() => {});
      } catch (err) {}
      try {
        window.close();
      } catch (err) {}
    } else {
      setExitError('Incorrect password. Try "1234" or "exit".');
    }
  };

  useEffect(() => {
    const handleSecretKeyDown = (e) => {
      // Don't capture when typing in inputs/textareas
      if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) {
        return;
      }

      if (e.key && e.key.length === 1) {
        secretBufferRef.current = (secretBufferRef.current + e.key.toLowerCase()).slice(-15);
        
        // Passphrases supported: "exit", "exit123", "admin", "admin123"
        if (
          secretBufferRef.current.endsWith('exit123') ||
          secretBufferRef.current.endsWith('exit') ||
          secretBufferRef.current.endsWith('admin123')
        ) {
          secretBufferRef.current = '';
          
          // 1. Exit Fullscreen Mode
          if (document.fullscreenElement || document.webkitFullscreenElement) {
            try {
              if (document.exitFullscreen) {
                document.exitFullscreen().catch(() => {});
              } else if (document.webkitExitFullscreen) {
                document.webkitExitFullscreen();
              }
            } catch (err) {}
          }

          // 2. Attempt window.close
          try {
            window.close();
          } catch (err) {}

          // 3. Show Exit confirmation dialog
          setExitNotification(true);
        }
      }
    };

    document.addEventListener('keydown', handleSecretKeyDown, true);
    window.addEventListener('keydown', handleSecretKeyDown, true);
    return () => {
      document.removeEventListener('keydown', handleSecretKeyDown, true);
      window.removeEventListener('keydown', handleSecretKeyDown, true);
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
    setIsChatLoading(false);
    setIsEmergencyDetected(false);
    setSymptomSummaryText(null);
    setChatHistory([
      { sender: 'assistant', text: UI_TRANSLATIONS[langCode].welcome }
    ]);
  };

  const handleSendChat = async (textToSend = null) => {
    const message = textToSend || chatInput;
    if (!message.trim() || isChatLoading) return;

    const updatedHistory = [...chatHistory, { sender: 'user', text: message }];
    setChatHistory(updatedHistory);
    setChatInput('');
    setIsChatLoading(true);

    setTimeout(() => chatBottomRef.current?.scrollIntoView({ behavior: 'smooth' }), 50);

    try {
      const reply = await apiService.sendChatMessage(message, language, chatHistory);
      setChatHistory(prev => [...prev, { sender: 'assistant', text: reply.response }]);
      
      if (reply.is_emergency) {
        setIsEmergencyDetected(true);
      }
      if (reply.symptom_summary) {
        setSymptomSummaryText(reply.symptom_summary);
        setSymptoms(reply.symptom_summary);
      } else if (reply.detected_symptom && reply.detected_symptom !== 'other') {
        if (!symptoms || symptoms.length < 5) {
          setSymptoms(reply.detected_symptom);
        }
      } else if (!symptoms && message.trim().length > 3 && reply.stage !== 'greeting' && reply.stage !== 'out_of_scope') {
        setSymptoms(message);
      }
      setTimeout(() => chatBottomRef.current?.scrollIntoView({ behavior: 'smooth' }), 50);
    } catch (err) {
      const errMsg = UI_TRANSLATIONS[language]?.chat_error_message || "Error connecting to server. Please try again.";
      setChatHistory(prev => [...prev, { sender: 'assistant', text: errMsg }]);
    } finally {
      setIsChatLoading(false);
    }
  };

  // 1. Trigger doctor matchmaking available queue
  const handleRequestDoctor = async () => {
    try {
      setScreen('searching');
      const activeSymptoms = symptomSummaryText || symptoms || "General Health Concern";
      const res = await apiService.requestConsultation(patientId, activeSymptoms, language, chatHistory, symptomSummaryText);
      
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
        } else if (data.type === 'media_toggle') {
          if (data.trackType === 'video') {
            setIsRemoteCameraOn(data.enabled);
          } else if (data.trackType === 'audio') {
            setIsRemoteMuted(!data.enabled);
          }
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
    const nextMuted = !isMuted;
    if (localStreamRef.current) {
      localStreamRef.current.getAudioTracks().forEach(track => {
        track.enabled = !nextMuted;
      });
    }
    setIsMuted(nextMuted);
    sendWsMessage({
      type: 'media_toggle',
      trackType: 'audio',
      enabled: !nextMuted
    });
  };

  const handleToggleCamera = () => {
    const nextCameraState = !isCameraOn;
    if (localStreamRef.current) {
      localStreamRef.current.getVideoTracks().forEach(track => {
        track.enabled = nextCameraState;
      });
    }
    setIsCameraOn(nextCameraState);
    sendWsMessage({
      type: 'media_toggle',
      trackType: 'video',
      enabled: nextCameraState
    });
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

  // 4. Initiates payment transaction record on backend and returns Razorpay order info
  const handleProceedToPayment = async () => {
    try {
      const res = await apiService.createPaymentOrder(prescription?.prescription_id, orderId);
      if (res.order_id) setOrderId(res.order_id);
      if (res.amount) setPrice(res.amount);
      if (res.product_name) setProductName(res.product_name);
      if (res.slot_id) setSlotId(res.slot_id);
      setRazorpayOrderId(res.razorpay_order_id);
      setRazorpayKeyId(res.key_id);
      setPaymentStatus('PENDING');
      setScreen('payment');
    } catch (err) {
      alert(`Failed to initialize payment order: ${err.message}`);
    }
  };

  const loadRazorpayScript = () => {
    return new Promise((resolve) => {
      if (window.Razorpay) {
        resolve(true);
        return;
      }
      const script = document.createElement("script");
      script.src = "https://checkout.razorpay.com/v1/checkout.js";
      script.onload = () => resolve(true);
      script.onerror = () => resolve(false);
      document.body.appendChild(script);
    });
  };

  const handleCancelPayment = async () => {
    if (orderId) {
      try {
        await apiService.cancelPayment(orderId);
      } catch (e) {
        console.warn("Cancel payment error:", e);
      }
    }
    setPaymentStatus('CANCELLED');
    handleReturnHome();
  };

  const handleSimulatedTestPayment = async () => {
    setPaymentStatus('PROCESSING');
    setTimeout(async () => {
      try {
        const res = await apiService.verifyPayment({
          order_id: orderId,
          razorpay_order_id: razorpayOrderId || `order_test_${orderId}`,
          razorpay_payment_id: `pay_test_${Date.now()}`,
          razorpay_signature: `sig_test_${orderId}`
        });
        
        if (res.success && res.payment_status === "SUCCESS" && res.payment_verified) {
          setPaymentStatus("SUCCESS");
          setScreen('dispensing');
          runDispenseSimulation(res.slot || slotId);
        } else {
          setPaymentStatus("FAILED");
          alert("Payment verification failed. Dispensing not authorized.");
        }
      } catch (err) {
        setPaymentStatus("FAILED");
        alert(`Verification failed: ${err.message}. Dispensing not authorized.`);
      }
    }, 1000);
  };

  const handlePayNow = async () => {
    setPaymentStatus('PROCESSING');

    // Dynamic mock fallback for local simulator
    if (razorpayOrderId && (razorpayOrderId.startsWith("rzp_mock_") || razorpayOrderId.startsWith("order_test_"))) {
      handleSimulatedTestPayment();
      return;
    }

    const loaded = await loadRazorpayScript();
    if (!loaded) {
      console.warn("Razorpay SDK not loaded; triggering test simulator fallback.");
      handleSimulatedTestPayment();
      return;
    }

    const options = {
      key: razorpayKeyId || "rzp_test_placeholder",
      amount: Math.round(price * 100), // paise
      currency: "INR",
      name: "AI Medical Vending Machine",
      description: `Payment for prescription: ${productName}`,
      order_id: razorpayOrderId,
      handler: async function (response) {
        setPaymentStatus('VERIFYING');
        try {
          const res = await apiService.verifyPayment({
            order_id: orderId,
            razorpay_order_id: response.razorpay_order_id,
            razorpay_payment_id: response.razorpay_payment_id,
            razorpay_signature: response.razorpay_signature
          });
          
          if (res.success && res.payment_status === "SUCCESS" && res.payment_verified) {
            setPaymentStatus("SUCCESS");
            setScreen('dispensing');
            runDispenseSimulation(res.slot || slotId);
          } else {
            setPaymentStatus("FAILED");
            alert("Payment signature verification failed. Dispensing not authorized.");
          }
        } catch (err) {
          setPaymentStatus("FAILED");
          alert(`Verification failed: ${err.message}. Dispensing not authorized.`);
        }
      },
      prefill: {
        name: "Patient",
        email: "patient@healthcare.com",
        contact: "9999999999"
      },
      theme: {
        color: "#0f172a"
      },
      modal: {
        ondismiss: function () {
          setPaymentStatus('CANCELLED');
        }
      }
    };

    try {
      const rzp = new window.Razorpay(options);
      rzp.on('payment.failed', function (resp) {
        setPaymentStatus('FAILED');
        alert(`Payment failed: ${resp.error.description}`);
      });
      rzp.open();
    } catch (err) {
      console.warn("Error opening Razorpay modal:", err);
      handleSimulatedTestPayment();
    }
  };

  const [dispenseStep, setDispenseStep] = useState(1);
  const [dispenseDone, setDispenseDone] = useState(false);
  const [dispenseError, setDispenseError] = useState(null);

  const runDispenseSimulation = async (slotToUse = null) => {
    setDispenseStep(1); // 1: "Payment Verified"
    setDispenseDone(false);
    setDispenseError(null);
    setDispenseStatus("PROCESSING");
    
    // Transition to 2: "Preparing Medicine..."
    setTimeout(() => {
      setDispenseStep(2);
    }, 1200);

    // Transition to 3: "Dispensing Medicine..." & call backend dispense API
    setTimeout(async () => {
      setDispenseStep(3);
      try {
        const dispenseRes = await apiService.dispenseMedicine(orderId, slotToUse || slotId, productName);
        if (dispenseRes.success) {
          // Transition to 4: "Medicine Dispensed Successfully"
          setTimeout(() => {
            setDispenseStep(4);
            setDispenseDone(true);
            setDispenseStatus("SUCCESS");
            setTimeout(() => {
              setScreen('completion');
            }, 2500);
          }, 1500);
        } else {
          setDispenseStatus("FAILED");
          setDispenseError(dispenseRes.message || "Mechanical dispensing simulator failed.");
        }
      } catch (err) {
        setDispenseStatus("FAILED");
        setDispenseError(err.message || "Dispensing mechanism failed.");
      }
    }, 2400);
  };

  const handleReturnHome = () => {
    setScreen('welcome');
    setSymptoms('');
    setChatHistory([]);
    setIsChatLoading(false);
    setIsEmergencyDetected(false);
    setSymptomSummaryText(null);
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

  // Go back exactly ONE STEP in the patient workflow
  const handleStepBack = () => {
    switch (screen) {
      case 'language':
        setScreen('welcome');
        break;
      case 'chat':
        setScreen('language');
        break;
      case 'searching':
        setScreen('chat');
        break;
      case 'doctor_found':
        setScreen('chat');
        break;
      case 'video_call':
        closeCallConnections();
        setScreen('chat');
        break;
      case 'prescription':
        setScreen('chat');
        break;
      case 'explanation':
        setScreen('prescription');
        break;
      case 'confirm':
        if (prescription) {
          setScreen('prescription');
        } else {
          setScreen('chat');
        }
        break;
      case 'payment':
        setPaymentStatus('PENDING');
        setSimulatedUPIActive(false);
        setScreen('confirm');
        break;
      default:
        handleReturnHome();
        break;
    }
  };

  // Inactivity timeout: safely return to welcome screen if a user leaves the kiosk idle
  // NEVER interrupts active medical workflows (video calls, active consultation, payment, prescription, dispensing)
  useEffect(() => {
    if (currentPath !== '/') return;
    if (screen === 'welcome') return;

    // Protected medical workflow screens where timeout is strictly forbidden
    const protectedScreens = ['video_call', 'prescription', 'explanation', 'confirm', 'payment', 'dispensing', 'completion'];
    if (protectedScreens.includes(screen)) return;

    // Never timeout if an active medical consultation, prescription, or payment/dispense processing is ongoing
    if (activeConsultation || prescription || paymentStatus === 'PROCESSING' || dispenseStatus === 'PROCESSING') return;

    let timeoutId;
    const resetTimer = () => {
      clearTimeout(timeoutId);
      timeoutId = setTimeout(() => {
        handleReturnHome();
      }, 90000); // 90 seconds idle
    };

    const userActivityEvents = ['touchstart', 'mousedown', 'keydown', 'scroll', 'click'];
    userActivityEvents.forEach(evt => window.addEventListener(evt, resetTimer, { passive: true }));
    resetTimer();

    return () => {
      clearTimeout(timeoutId);
      userActivityEvents.forEach(evt => window.removeEventListener(evt, resetTimer));
    };
  }, [currentPath, screen, activeConsultation, prescription, paymentStatus, dispenseStatus]);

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
    setIsCameraOn(true);
    setIsMuted(false);
    setIsRemoteCameraOn(true);
    setIsRemoteMuted(false);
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
        } else if (data.type === 'media_toggle') {
          if (data.trackType === 'video') {
            setIsRemoteCameraOn(data.enabled);
          } else if (data.trackType === 'audio') {
            setIsRemoteMuted(!data.enabled);
          }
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

  // Dynamic SVG Vector Logo in Motion (Heart Caring Hands + 3D Medical Cross + Embedded Capsule + AI Cybernetic Orbits)
  const renderHeartCrossLogo = (size = 190) => (
    <div className="heart-cross-emblem-wrap" style={{ width: size, height: size }}>
      <div className="heart-cross-halo"></div>
      <svg 
        className="heart-cross-svg" 
        viewBox="0 0 240 240" 
        fill="none" 
        xmlns="http://www.w3.org/2000/svg"
      >
        <defs>
          {/* 1. Left Ribbon Gradient (Electric Cyan to Deep Oceanic Azure) */}
          <linearGradient id="hc_left_ribbon" x1="40" y1="40" x2="110" y2="200" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#38bdf8" />
            <stop offset="35%" stopColor="#22d3ee" />
            <stop offset="65%" stopColor="#0891b2" />
            <stop offset="100%" stopColor="#0f766e" />
          </linearGradient>

          {/* 2. Left Ribbon Inner 3D Highlight Curve */}
          <linearGradient id="hc_left_highlight" x1="50" y1="50" x2="100" y2="170" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#e0f2fe" stopOpacity="0.8" />
            <stop offset="50%" stopColor="#38bdf8" stopOpacity="0.4" />
            <stop offset="100%" stopColor="#0284c7" stopOpacity="0" />
          </linearGradient>

          {/* 3. Right Wing Ribbon Gradient (Swooping Cyan/Aqua) */}
          <linearGradient id="hc_right_ribbon" x1="210" y1="50" x2="130" y2="160" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#22d3ee" />
            <stop offset="40%" stopColor="#06b6d4" />
            <stop offset="85%" stopColor="#0284c7" />
            <stop offset="100%" stopColor="#0369a1" />
          </linearGradient>

          {/* 4. Bottom Caring Palm & Fingers (Gentle Warm Coral-Pink to Cyan Palm) */}
          <linearGradient id="hc_cradle_hand" x1="215" y1="120" x2="115" y2="215" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#fb7185" />
            <stop offset="30%" stopColor="#f43f5e" />
            <stop offset="65%" stopColor="#38bdf8" />
            <stop offset="100%" stopColor="#22d3ee" />
          </linearGradient>

          {/* 5. Glowing Teal Medical Cross Gradients (Matching User Image) */}
          <linearGradient id="hc_teal_cross" x1="60" y1="50" x2="180" y2="170" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#22d3ee" />
            <stop offset="35%" stopColor="#06b6d4" />
            <stop offset="70%" stopColor="#0891b2" />
            <stop offset="100%" stopColor="#0e7490" />
          </linearGradient>

          <linearGradient id="hc_teal_cross_glow" x1="60" y1="50" x2="180" y2="170" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#67e8f9" />
            <stop offset="50%" stopColor="#22d3ee" />
            <stop offset="100%" stopColor="#06b6d4" />
          </linearGradient>

          {/* 6. Tilted 3D Capsule Pill Gradients (White Top-Right / Teal Bottom-Left) */}
          <linearGradient id="hc_tilted_pill_white" x1="-15" y1="-32" x2="15" y2="0" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#ffffff" />
            <stop offset="60%" stopColor="#f8fafc" />
            <stop offset="100%" stopColor="#e2e8f0" />
          </linearGradient>

          <linearGradient id="hc_tilted_pill_teal" x1="-15" y1="0" x2="15" y2="32" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#22d3ee" />
            <stop offset="40%" stopColor="#06b6d4" />
            <stop offset="85%" stopColor="#0891b2" />
            <stop offset="100%" stopColor="#0f766e" />
          </linearGradient>

          {/* Glow Filters */}
          <filter id="hc_aura_blur" x="-30%" y="-30%" width="160%" height="160%">
            <feGaussianBlur stdDeviation="6" result="blur" />
            <feComposite in="SourceGraphic" in2="blur" operator="over" />
          </filter>

          <filter id="hc_node_sparkle" x="-80%" y="-80%" width="260%" height="260%">
            <feGaussianBlur stdDeviation="3.5" result="glow" />
            <feMerge>
              <feMergeNode in="glow" />
              <feMergeNode in="glow" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>

          <filter id="hc_cross_shadow" x="-30%" y="-30%" width="160%" height="160%">
            <feDropShadow dx="0" dy="6" stdDeviation="10" floodColor="rgba(6, 182, 212, 0.55)" />
          </filter>

          <filter id="hc_pill_shadow" x="-50%" y="-50%" width="200%" height="200%">
            <feDropShadow dx="-2" dy="5" stdDeviation="5" floodColor="rgba(0, 20, 35, 0.7)" />
          </filter>
        </defs>

        {/* ============================================================
            LAYER 1: CYBERNETIC AI ORBIT RINGS & GLOWING SATELLITE NODES
            ============================================================ */}
        {/* Outer Orbit Track (Clockwise Smooth Rotation) */}
        <g className="emblem-orbit-outer">
          {/* Main Orbit Ellipse/Circle */}
          <circle cx="120" cy="120" r="108" stroke="rgba(34, 211, 238, 0.3)" strokeWidth="1.6" strokeDasharray="18 12 6 12" strokeLinecap="round" />
          <circle cx="120" cy="120" r="108" stroke="rgba(6, 182, 212, 0.12)" strokeWidth="0.8" />
          
          {/* Glowing Satellite Nodes with Halos (Top, Right, Left) */}
          <g className="emblem-node-glow">
            {/* Top Node */}
            <circle cx="120" cy="12" r="10" fill="rgba(34, 211, 238, 0.15)" />
            <circle cx="120" cy="12" r="5" fill="#38bdf8" filter="url(#hc_node_sparkle)" />
            <circle cx="120" cy="12" r="2" fill="#ffffff" />

            {/* Right Node */}
            <circle cx="228" cy="120" r="9" fill="rgba(34, 211, 238, 0.15)" />
            <circle cx="228" cy="120" r="4.5" fill="#22d3ee" filter="url(#hc_node_sparkle)" />
            <circle cx="228" cy="120" r="1.8" fill="#ffffff" />

            {/* Left Node */}
            <circle cx="12" cy="120" r="9" fill="rgba(34, 211, 238, 0.15)" />
            <circle cx="12" cy="120" r="4.5" fill="#06b6d4" filter="url(#hc_node_sparkle)" />
            <circle cx="12" cy="120" r="1.8" fill="#ffffff" />
          </g>
        </g>

        {/* Inner Counter-Rotating Orbit Track (Reverse Spin) */}
        <g className="emblem-orbit-inner">
          <circle cx="120" cy="120" r="92" stroke="rgba(56, 189, 248, 0.18)" strokeWidth="1.2" strokeDasharray="32 18 10 18" strokeLinecap="round" />
          <circle cx="120" cy="120" r="80" stroke="rgba(20, 184, 166, 0.15)" strokeWidth="0.8" strokeDasharray="6 10" />
        </g>

        {/* ============================================================
            LAYER 2: CARING HANDS HEART RIBBONS (BREATHING & LEVITATING)
            ============================================================ */}
        <g className="emblem-heart-group">
          {/* Ambient Heart Backdrop Glow */}
          <path
            d="M 120 48 C 88 18 32 36 28 86 C 24 130 68 172 120 206 C 172 172 216 130 212 86 C 208 36 152 18 120 48 Z"
            fill="none"
            stroke="rgba(6, 182, 212, 0.2)"
            strokeWidth="8"
            filter="url(#hc_aura_blur)"
          />

          {/* Left Caring Hand Ribbon (Sweeping 3D Cyan-Blue Curve) */}
          <path
            d="M 118 46 C 88 18 34 32 28 82 C 22 126 64 168 120 206 C 78 180 44 142 46 98 C 48 64 82 44 118 64 Z"
            fill="url(#hc_left_ribbon)"
            filter="url(#hc_aura_blur)"
          />
          {/* Left Ribbon Specular Sheen Overlay */}
          <path
            d="M 112 50 C 86 28 42 40 36 84 C 32 118 66 156 106 186 C 68 162 48 132 50 96 C 52 68 84 50 112 50 Z"
            fill="url(#hc_left_highlight)"
          />

          {/* Right Upper Wing Ribbon (Cyan Teardrop Curve) */}
          <path
            d="M 122 48 C 150 20 202 36 208 84 C 212 118 184 148 144 150 C 168 138 186 116 186 90 C 186 64 152 46 122 66 Z"
            fill="url(#hc_right_ribbon)"
            filter="url(#hc_aura_blur)"
          />

          {/* Bottom Caring Palm & Fingers (Gentle Coral-Pink Cradling Base to Cyan Palm) */}
          <path
            d="M 204 102 C 210 142 174 186 120 208 C 148 194 178 170 184 144 C 188 126 196 112 204 102 Z"
            fill="url(#hc_cradle_hand)"
            filter="url(#hc_aura_blur)"
          />
          {/* Inner Cradling Hand Extension */}
          <path
            d="M 120 206 C 146 192 172 170 174 144 C 160 156 138 172 120 184 Z"
            fill="url(#hc_cradle_hand)"
            opacity="0.85"
          />

          {/* ============================================================
              LAYER 3: 3D ROUNDED MEDICAL CROSS (ELEVATED & BEVELED)
              ============================================================ */}
          {/* ============================================================
              LAYER 3: GLOWING TEAL MEDICAL CROSS (FROM USER REFERENCE IMAGE)
              ============================================================ */}
          <g className="emblem-cross-3d" filter="url(#hc_cross_shadow)">
            {/* Outer Cyan Neon Glow Chamfer */}
            <rect x="96" y="54" width="48" height="112" rx="20" fill="url(#hc_teal_cross_glow)" opacity="0.4" filter="url(#hc_aura_blur)" />
            <rect x="64" y="86" width="112" height="48" rx="20" fill="url(#hc_teal_cross_glow)" opacity="0.4" filter="url(#hc_aura_blur)" />

            {/* Main Vibrant Teal Cross Body */}
            <rect x="98" y="56" width="44" height="108" rx="18" fill="url(#hc_teal_cross)" stroke="#67e8f9" strokeWidth="1.6" />
            <rect x="66" y="88" width="108" height="44" rx="18" fill="url(#hc_teal_cross)" stroke="#67e8f9" strokeWidth="1.6" />

            {/* Inner Corner Welds for Seamless Cross Surface */}
            <circle cx="98" cy="88" r="4" fill="url(#hc_teal_cross)" />
            <circle cx="142" cy="88" r="4" fill="url(#hc_teal_cross)" />
            <circle cx="98" cy="132" r="4" fill="url(#hc_teal_cross)" />
            <circle cx="142" cy="132" r="4" fill="url(#hc_teal_cross)" />

            {/* Inner Rounded Inset Contour (Double outline as in reference image) */}
            <rect x="104" y="62" width="32" height="96" rx="12" fill="none" stroke="rgba(255, 255, 255, 0.75)" strokeWidth="1.4" />
            <rect x="72" y="94" width="96" height="32" rx="12" fill="none" stroke="rgba(255, 255, 255, 0.75)" strokeWidth="1.4" />
          </g>

          {/* ============================================================
              LAYER 4: TILTED 3D MEDICINE CAPSULE PILL (FROM USER REFERENCE)
              ============================================================ */}
          <g className="emblem-capsule-group" transform="translate(120, 110) rotate(-38)" filter="url(#hc_pill_shadow)">
            {/* Top-Right Half (Pure Pearl White Dome) */}
            <path
              d="M -15 0 L -15 -16 C -15 -24.8, -8.3 -32, 0 -32 C 8.3 -32, 15 -24.8, 15 -16 L 15 0 Z"
              fill="url(#hc_tilted_pill_white)"
              stroke="rgba(255, 255, 255, 0.95)"
              strokeWidth="0.8"
            />

            {/* Bottom-Left Half (Vibrant Teal / Cyan Dome) */}
            <path
              d="M -15 0 L 15 0 L 15 16 C 15 24.8, 8.3 32, 0 32 C -8.3 32, -15 24.8, -15 16 Z"
              fill="url(#hc_tilted_pill_teal)"
              stroke="rgba(34, 211, 238, 0.8)"
              strokeWidth="0.8"
            />

            {/* Center Dividing Seam Ring */}
            <line x1="-15" y1="0" x2="15" y2="0" stroke="rgba(255, 255, 255, 0.95)" strokeWidth="1.4" />
            <line x1="-15" y1="0.8" x2="15" y2="0.8" stroke="rgba(8, 47, 73, 0.35)" strokeWidth="0.8" />

            {/* 3D Specular Highlight Arc on White Dome */}
            <path
              d="M -8 -16 C -8 -23, -3 -27, 3 -27"
              stroke="#ffffff"
              strokeWidth="2.2"
              strokeLinecap="round"
              opacity="0.95"
            />

            {/* Specular Sheen on Teal Half */}
            <circle cx="-5" cy="14" r="1.4" fill="#ffffff" opacity="0.8" />

            {/* Subtle Pill Shimmer Sweep Effect */}
            <ellipse cx="0" cy="0" rx="9" ry="24" fill="rgba(255, 255, 255, 0.12)" className="emblem-capsule-shimmer" />
          </g>

          {/* Center Precision Energy Sparkle */}
          <circle cx="120" cy="110" r="1.8" fill="#ffffff" filter="url(#hc_node_sparkle)" />
        </g>
      </svg>
    </div>
  );

  // Opening Screen: displays big WELCOME, Logo in Motion, and machine title for 3 seconds before auto-advancing
  const renderOpening = () => (
    <div 
      className="opening-screen-container"
      onClick={() => setScreen('welcome')}
      role="button"
      tabIndex={0}
      title="Tap to continue"
    >
      <div className="standby-glow standby-glow-1"></div>

      <div className="opening-content">
        {/* 1. Big WELCOME Text */}
        <h1 className="opening-welcome-title">
          W E L C O M E
        </h1>

        {/* 2. Logo in Motion */}
        <div className="opening-logo-wrap">
          {renderHeartCrossLogo(200)}
        </div>

        {/* 3. Machine Title */}
        <h2 className="opening-machine-title">
          AI-Based Smart Medical Vending Machine
        </h2>

        {/* 4. Initializing Loading Progress Bar */}
        <div className="opening-loading-bar-wrap">
          <div className="opening-progress-track">
            <div className="opening-progress-fill"></div>
          </div>
          <span className="opening-loading-text">System Loading... Please Wait</span>
        </div>
      </div>
    </div>
  );

  // Screen 2: Interactive Welcome & Language Screen
  const renderWelcome = () => (
    <div className="welcome-stage">
      {/* Soft Ambient Medical Aura */}
      <div className="welcome-glow-sphere welcome-glow-1"></div>
      <div className="welcome-glow-sphere welcome-glow-2"></div>

      {/* Main Interactive Healthcare Content */}
      <div className="welcome-content">
        {/* Pill Badge Centered in Middle */}
        <div className="welcome-badge-wrap">
          <div className="project-eyebrow">
            <span className="eyebrow-dot"></span>
            <span>AI-POWERED SMART HEALTHCARE</span>
          </div>
        </div>

        {/* Main Heading at Top */}
        <h1 className="welcome-hero-title">
          {t('welcome_hero_heading')}
        </h1>

        {/* Central Unique Medical-AI Emblem in Motion (Middle) */}
        <div className="emblem-wrapper" aria-hidden="true" style={{ width: '160px', height: '160px', margin: '6px 0' }}>
          {renderHeartCrossLogo(160)}
        </div>

        {/* Proximity Simulator Banner (Only active when calibration panel is engaged for testing) */}
        {!personDetected && showDemoPanel ? (
          <div className="glass-panel" style={{ width: '100%', maxWidth: '480px', padding: '16px', border: '1px solid rgba(239, 68, 68, 0.3)', margin: '8px 0' }}>
            <div style={{ color: 'var(--danger)', fontWeight: 700, marginBottom: '6px', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px' }}>
              <span>⚠️</span> Standby Mode
            </div>
            <p style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', marginBottom: '12px' }}>
              Proximity sensor is idle. Please activate sensor to simulate patient approach.
            </p>
            <button className="touch-btn touch-btn-primary glow-effect" style={{ padding: '8px 20px', fontSize: '0.9rem' }} onClick={() => handleToggleState('person_detected', personDetected)}>
              Activate Proximity Sensor
            </button>
          </div>
        ) : (
          /* Primary Prominent Touch Button */
          <button
            className="welcome-start-btn"
            onClick={handleStart}
            aria-label={t('tap_to_start')}
          >
            <span>{t('tap_to_start')}</span>
            <span className="btn-chevron">➔</span>
          </button>
        )}

        {/* Available Languages Bar */}
        <div className="welcome-languages-card">
          <span className="languages-label">{t('available_languages_label')}</span>
          <div className="languages-pills">
            <button
              type="button"
              className={`lang-pill ${language === 'en' ? 'active' : ''}`}
              onClick={() => setLanguage('en')}
            >
              English
            </button>
            <button
              type="button"
              className={`lang-pill ${language === 'kn' ? 'active' : ''}`}
              onClick={() => setLanguage('kn')}
            >
              ಕನ್ನಡ (Kannada)
            </button>
            <button
              type="button"
              className={`lang-pill ${language === 'hi' ? 'active' : ''}`}
              onClick={() => setLanguage('hi')}
            >
              हिन्दी (Hindi)
            </button>
          </div>
        </div>
      </div>

      {/* Screen Footer */}
      <footer className="welcome-footer">
        <span
          className="footer-secure-icon"
          onClick={() => setShowExitModal(true)}
          style={{ cursor: 'pointer', padding: '4px' }}
          title="Staff Kiosk Exit (PIN: 1234)"
        >
          🛡️
        </span>
        <span onClick={() => setShowExitModal(true)} style={{ cursor: 'pointer' }} title="Staff Kiosk Exit">
          {t('kiosk_footer')}
        </span>
      </footer>
    </div>
  );

  const renderLanguageSelection = () => (
    <div className="flex-center" style={{ flexDirection: 'column', height: '100%', gap: '30px' }}>
      <h2 style={{ fontSize: '2rem', fontWeight: 700 }}>{t('select_language_title')}</h2>
      <div style={{ display: 'flex', flexDirection: 'column', gap: '16px', width: '100%', maxWidth: '400px' }}>
        <button className="touch-btn touch-btn-secondary" style={{ padding: '20px', fontSize: '1.25rem' }} onClick={() => handleSelectLanguage('en')}>English</button>
        <button className="touch-btn touch-btn-secondary" style={{ padding: '20px', fontSize: '1.25rem' }} onClick={() => handleSelectLanguage('kn')}>ಕನ್ನಡ (Kannada)</button>
        <button className="touch-btn touch-btn-secondary" style={{ padding: '20px', fontSize: '1.25rem' }} onClick={() => handleSelectLanguage('hi')}>हिन्दी (Hindi)</button>
        
        <button
          className="touch-btn touch-btn-secondary"
          style={{ padding: '15px', fontSize: '1.05rem', border: '1.5px dashed rgba(255,255,255,0.25)', color: '#ffffff', marginTop: '10px' }}
          onClick={handleStepBack}
        >
          ⬅ {t('go_back')}
        </button>
      </div>
    </div>
  );

  const renderChatbot = () => (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '15px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
          <button
            onClick={handleStepBack}
            className="touch-btn touch-btn-secondary"
            style={{ padding: '6px 14px', fontSize: '0.85rem', borderRadius: '8px', border: '1px solid rgba(255,255,255,0.2)', color: '#ffffff' }}
            title={t('go_back')}
          >
            ⬅ {t('go_back')}
          </button>
          <h2 style={{ fontSize: '1.4rem', fontWeight: 700, margin: 0 }}>{t('chat_title')}</h2>
        </div>
        <span style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>Patient ID: <strong>{patientId}</strong></span>
      </div>

      {isEmergencyDetected && (
        <div style={{
          background: 'rgba(239, 68, 68, 0.15)',
          border: '2px solid #ef4444',
          borderRadius: '12px',
          padding: '12px 16px',
          marginBottom: '14px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '12px',
          boxShadow: '0 0 15px rgba(239, 68, 68, 0.3)'
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <span style={{ fontSize: '1.8rem' }}>🚨</span>
            <div>
              <strong style={{ color: '#ef4444', fontSize: '0.95rem', display: 'block' }}>
                {t('emergency_alert_title')}
              </strong>
              <span style={{ color: '#fff', fontSize: '0.82rem' }}>
                {t('emergency_alert_call')}
              </span>
            </div>
          </div>
          <a href="tel:112" style={{
            background: '#ef4444',
            color: '#fff',
            padding: '8px 14px',
            borderRadius: '8px',
            textDecoration: 'none',
            fontWeight: 'bold',
            fontSize: '0.85rem',
            whiteSpace: 'nowrap'
          }}>
            📞 Call 112
          </a>
        </div>
      )}

      {symptomSummaryText && (
        <div style={{
          background: 'rgba(16, 185, 129, 0.12)',
          border: '1px solid rgba(16, 185, 129, 0.4)',
          borderRadius: '12px',
          padding: '12px 16px',
          marginBottom: '12px',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: '10px'
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <span style={{ fontSize: '1.3rem' }}>📋</span>
            <span style={{ fontSize: '0.85rem', color: '#10b981', fontWeight: 600 }}>
              {t('symptom_summary_title')}
            </span>
          </div>
          <button 
            className="touch-btn touch-btn-primary glow-effect" 
            onClick={handleRequestDoctor}
            style={{ padding: '8px 16px', fontSize: '0.85rem', background: '#10b981', whiteSpace: 'nowrap' }}
          >
            🩺 {t('proceed_to_doctor')}
          </button>
        </div>
      )}

      <div className="chat-container">
        {chatHistory.map((chat, index) => (
          <div key={index} className={`chat-bubble ${chat.sender === 'user' ? 'chat-bubble-user' : 'chat-bubble-assistant'}`}>
            {chat.text}
          </div>
        ))}
        {isChatLoading && (
          <div className="chat-bubble chat-bubble-assistant" style={{ display: 'flex', alignItems: 'center', gap: '8px', opacity: 0.85 }}>
            <span style={{ fontSize: '0.9rem', color: 'var(--accent)' }}>💭 {t('typing_indicator')}</span>
          </div>
        )}
        <div ref={chatBottomRef} />
      </div>

      <div style={{ margin: '15px 0 10px 0' }}>
        <span style={{ fontSize: '0.9rem', color: 'var(--text-secondary)', display: 'block', marginBottom: '8px' }}>
          {t('common_concerns')}:
        </span>
        <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
          {['fever', 'headache', 'cold', 'cough', 'body_pain', 'other'].map((concern) => (
            <button key={concern} className="touch-btn touch-btn-secondary" style={{ padding: '8px 14px', fontSize: '0.85rem' }}
                    disabled={isChatLoading}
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
          disabled={isChatLoading}
          onChange={(e) => setChatInput(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && !isChatLoading && handleSendChat()}
          style={{
            flex: 1,
            background: 'rgba(15, 23, 42, 0.8)',
            border: '1px solid var(--panel-border)',
            borderRadius: '12px',
            color: '#fff',
            padding: '16px',
            fontSize: '1rem',
            outline: 'none',
            opacity: isChatLoading ? 0.7 : 1
          }}
        />
        <button 
          className="touch-btn touch-btn-primary" 
          disabled={isChatLoading || !chatInput.trim()} 
          onClick={() => handleSendChat()} 
          style={{ padding: '16px 24px', opacity: (isChatLoading || !chatInput.trim()) ? 0.6 : 1 }}
        >
          <span>{isChatLoading ? '⌛' : '➔'}</span>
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
        {t('finding_doctor_sub')}
      </p>
      <button className="touch-btn touch-btn-secondary" style={{ padding: '12px 24px', marginTop: '20px' }} onClick={handleReturnHome}>
        ✕ {t('cancel_consultation_btn')}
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
          ✕ {t('cancel_btn')}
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
            {!isRemoteCameraOn ? (
              <div style={{ width: '100%', height: '100%', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', background: '#020617', color: '#64748b' }}>
                <span style={{ fontSize: '3rem', marginBottom: '10px' }}>📹✕</span>
                <span style={{ fontSize: '0.95rem', fontWeight: 600 }}>Doctor's camera is off</span>
              </div>
            ) : remoteVideoSim ? (
              <canvas ref={remoteCanvasRef} width="640" height="480" style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}></canvas>
            ) : (
              <video ref={remoteVideoRef} autoPlay playsInline muted={isRemoteMuted} style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}></video>
            )}
            
            {/* Float PIP feed */}
            <div style={{ position: 'absolute', bottom: '15px', right: '15px', width: '130px', height: '100px', borderRadius: '8px', border: '2px solid var(--accent)', overflow: 'hidden', zIndex: 10, background: '#000' }}>
              {!isCameraOn ? (
                <div style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#090d16', color: '#64748b', fontSize: '0.75rem' }}>
                  Camera Off
                </div>
              ) : localVideoSim ? (
                <canvas ref={localCanvasRef} width="160" height="120" style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}></canvas>
              ) : (
                <video ref={localVideoRef} autoPlay muted playsInline style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}></video>
              )}
            </div>

            <div style={{ position: 'absolute', top: '15px', left: '15px', background: 'rgba(15,23,42,0.6)', padding: '6px 12px', borderRadius: '8px', fontSize: '0.85rem', display: 'flex', alignItems: 'center', gap: '6px' }}>
              Speaking with: <strong>{matchedDoctor?.name}</strong>
              {isRemoteMuted && <span style={{ color: '#ef4444', fontSize: '0.8rem', fontWeight: 'bold' }}>🎙️✕ Muted</span>}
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
            <strong style={{ fontSize: '1.1rem' }}>{prescription?.doctor_name || matchedDoctor?.name || "Dr. Steve"}</strong>
          </div>
          <div>
            <span style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', display: 'block' }}>{t('doctor_id_label')}</span>
            <strong style={{ fontSize: '1.1rem' }}>{prescription?.doctor_id || "steve"}</strong>
          </div>
          <div style={{ gridColumn: 'span 2' }}>
            <span style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', display: 'block' }}>{t('medicine_name_label')}</span>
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

  const getPaymentStatusMessage = () => {
    switch (paymentStatus) {
      case 'PENDING':
        return 'Waiting for payment...';
      case 'PROCESSING':
        return 'Payment processing...';
      case 'VERIFYING':
        return 'Verifying payment signature...';
      case 'SUCCESS':
        return 'Payment successful.';
      case 'FAILED':
        return 'Payment failed.';
      case 'CANCELLED':
        return 'Payment cancelled.';
      case 'EXPIRED':
        return 'Payment expired.';
      default:
        return 'Waiting for payment...';
    }
  };

  const renderPayment = () => (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', justifyContent: 'space-between', alignItems: 'center' }}>
      <div style={{ width: '100%', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <h2 style={{ fontSize: '1.8rem', fontWeight: 700 }}>Razorpay Payment Gateway</h2>
        <span style={{ background: 'rgba(59, 130, 246, 0.2)', color: '#60a5fa', border: '1px solid rgba(59, 130, 246, 0.4)', borderRadius: '20px', padding: '4px 12px', fontSize: '0.8rem', fontWeight: 600 }}>
          🛡️ TEST MODE ONLY
        </span>
      </div>

      <div className="glass-panel flex-center" style={{ flexDirection: 'column', gap: '18px', width: '100%', maxWidth: '450px', padding: '28px' }}>
        <div style={{ width: '100%', textAlign: 'left', borderBottom: '1px solid rgba(255,255,255,0.05)', paddingBottom: '10px' }}>
          <span style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>Medicine Prescribed:</span>
          <div style={{ fontSize: '1.25rem', fontWeight: 700, color: 'var(--primary)' }}>{productName}</div>
          <div style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', marginTop: '4px' }}>Dispensing Slot: <strong style={{ color: '#fff' }}>{slotId}</strong></div>
        </div>
        <span style={{ fontSize: '0.9rem', color: 'var(--text-secondary)', alignSelf: 'flex-start' }}>{t('order_id_label')}: <strong>{orderId}</strong></span>
        
        <div style={{ textAlign: 'center', margin: '10px 0' }}>
          <span style={{ fontSize: '0.95rem', color: 'var(--text-secondary)' }}>{t('amount_label')}</span>
          <h1 style={{ fontSize: '3rem', color: 'var(--secondary)', fontWeight: 800 }}>₹{price}</h1>
        </div>

        <div style={{ textAlign: 'center', padding: '10px', borderRadius: '8px', background: 'rgba(255,255,255,0.05)', width: '100%' }}>
          <span style={{ fontSize: '0.9rem', fontWeight: 600, color: paymentStatus === 'SUCCESS' ? 'var(--success)' : paymentStatus === 'FAILED' ? 'var(--danger)' : 'var(--primary)' }}>
            Status: {getPaymentStatusMessage()}
          </span>
        </div>

        {paymentStatus !== 'SUCCESS' && paymentStatus !== 'VERIFYING' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', width: '100%' }}>
            <button className="touch-btn touch-btn-primary glow-effect" style={{ width: '100%', padding: '16px', fontSize: '1.1rem' }} onClick={handlePayNow}>
              💳 Proceed to Payment (Razorpay Test)
            </button>
            <button className="touch-btn touch-btn-secondary" style={{ width: '100%', padding: '10px', fontSize: '0.85rem', border: '1px dashed rgba(255,255,255,0.2)' }} onClick={handleSimulatedTestPayment}>
              ⚡ Quick Test Mode Simulation
            </button>
          </div>
        )}
      </div>

      <div style={{ display: 'flex', gap: '15px', width: '100%' }}>
        <button className="touch-btn touch-btn-danger" style={{ flex: 1 }} onClick={handleCancelPayment}>
          ✕ {t('cancel_btn')}
        </button>
      </div>
    </div>
  );

  const renderDispensing = () => {
    const steps = [
      "Payment Verified",
      "Preparing Medicine...",
      "Dispensing Medicine...",
      "Medicine Dispensed Successfully"
    ];
    
    return (
      <div className="flex-center" style={{ flexDirection: 'column', height: '100%', gap: '25px', textAlign: 'center' }}>
        <h2 style={{ fontSize: '2rem', fontWeight: 700 }}>{t('dispensing_title')}</h2>
        
        {dispenseError ? (
          <div className="glass-panel" style={{ border: '1px solid var(--danger)', padding: '24px', maxWidth: '500px', width: '100%', background: 'rgba(239, 68, 68, 0.1)' }}>
            <div style={{ fontSize: '3rem', marginBottom: '10px' }}>⚠️</div>
            <h3 style={{ color: 'var(--danger)', fontSize: '1.3rem', fontWeight: 700, marginBottom: '8px' }}>Dispensing Failed</h3>
            <p style={{ color: '#fff', fontSize: '0.95rem', marginBottom: '15px' }}>{dispenseError}</p>
            <p style={{ color: 'var(--text-secondary)', fontSize: '0.85rem', marginBottom: '20px' }}>
              Note: Your payment is verified. Order ID: <strong>{orderId}</strong>. Please contact machine administrator.
            </p>
            <button className="touch-btn touch-btn-secondary" style={{ padding: '12px 28px' }} onClick={handleReturnHome}>
              Return to Home
            </button>
          </div>
        ) : (
          <>
            <div className="dispenser-visualizer glow-effect" style={{ width: '100%', maxWidth: '500px' }}>
              {dispenseStep < 4 ? (
                <div className="coil-spinner"></div>
              ) : (
                <div style={{ fontSize: '4.5rem', color: 'var(--success)' }}>📦</div>
              )}
              <span style={{ position: 'absolute', bottom: '15px', right: '15px', fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                ⚙️ {t('hardware_status_sim')}
              </span>
            </div>

            <div style={{ width: '100%', maxWidth: '500px', display: 'flex', flexDirection: 'column', gap: '12px' }}>
              {steps.map((text, idx) => {
                const stepNum = idx + 1;
                let isCompleted = dispenseStep > stepNum;
                let isCurrent = dispenseStep === stepNum;
                
                return (
                  <div key={idx} style={{ 
                    display: 'flex', 
                    gap: '14px', 
                    alignItems: 'center', 
                    fontSize: '1.1rem', 
                    textAlign: 'left', 
                    padding: '8px 14px',
                    borderRadius: '8px',
                    background: isCurrent ? 'rgba(99, 102, 241, 0.15)' : 'transparent',
                    opacity: dispenseStep >= stepNum ? 1 : 0.35 
                  }}>
                    <span style={{ 
                      color: isCompleted ? 'var(--success)' : (isCurrent ? 'var(--primary)' : 'var(--text-muted)'),
                      fontWeight: 'bold',
                      fontSize: '1.2rem'
                    }}>
                      {isCompleted ? '✓' : (isCurrent ? '●' : '○')}
                    </span>
                    <span style={{ 
                      color: isCompleted ? 'var(--success)' : (isCurrent ? '#fff' : 'var(--text-muted)'),
                      fontWeight: isCurrent ? 700 : 400
                    }}>
                      {text}
                    </span>
                  </div>
                );
              })}
            </div>
          </>
        )}
      </div>
    );
  };

  const renderCompletion = () => (
    <div className="thankyou-stage">
      {/* Floating subtle silhouettes */}
      <div className="thankyou-bg-silhouette thankyou-sil-1">✚</div>
      <div className="thankyou-bg-silhouette thankyou-sil-2">💊</div>

      {/* Checkmark in Glowing Circle */}
      <div className="thankyou-check-circle" aria-hidden="true">
        <svg className="thankyou-check-svg" viewBox="0 0 52 52" fill="none">
          <circle cx="26" cy="26" r="23" stroke="#2dd4bf" strokeWidth="2.5" strokeOpacity="0.4" />
          <path
            className="checkmark-stroke"
            d="M15 27 L23 35 L37 19"
            stroke="#34d399"
            strokeWidth="4"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </div>

      {/* Primary Reassuring Healthcare Messages */}
      <h2 className="thankyou-hero-title">{t('thank_you_heading')}</h2>
      <p className="thankyou-hero-sub">{t('thank_you_sub')}</p>
      <p className="thankyou-trust-note">{t('thank_you_trust')}</p>

      {/* Safe Dispensed Item Verification Card */}
      <div className="thankyou-product-card">
        <div className="thankyou-product-row">
          <div>
            <span style={{ fontSize: '0.8rem', color: '#94a3b8', textTransform: 'uppercase', letterSpacing: '0.5px' }}>
              {t('dispensed_item_label')}
            </span>
            <div className="thankyou-item-title">{productName || "Prescribed Medication"}</div>
          </div>
          <div className="thankyou-status-pill">
            <span>✓</span> {t('status_dispensed')}
          </div>
        </div>

        {slotId && (
          <div style={{ fontSize: '0.85rem', color: '#94a3b8', marginTop: '6px' }}>
            {t('slot_label')}: <strong style={{ color: '#f8fafc' }}>{slotId}</strong>
            {price > 0 && <span style={{ marginLeft: '14px' }}>{t('price_label')}: <strong style={{ color: '#2dd4bf' }}>₹{price}</strong></span>}
          </div>
        )}

        {/* Dispenser tray reminder banner */}
        <div className="thankyou-pickup-banner">
          <span className="pickup-pulse-arrow">⬇️</span>
          <span>{t('dispense_pickup_notice')}</span>
        </div>
      </div>

      {/* Closing Wish */}
      <p className="thankyou-closing-note">{t('thank_you_closing')}</p>

      {/* Prominent Finish Button - Safely resets patient flow */}
      <button
        className="thankyou-finish-btn"
        onClick={handleReturnHome}
        aria-label={t('finish_btn')}
      >
        <span>{t('finish_btn')}</span>
        <span>✓</span>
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
              <input type="text" value={docUsername} onChange={(e) => setDocUsername(e.target.value)} placeholder="Username" required
                     style={{ background: 'rgba(15,23,42,0.8)', border: '1px solid var(--panel-border)', padding: '10px', color: '#fff', borderRadius: '8px' }}/>
            </div>
            
            <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
              <label style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>Password:</label>
              <input type="password" value={docPassword} onChange={(e) => setDocPassword(e.target.value)} placeholder="••••••••" required
                     style={{ background: 'rgba(15,23,42,0.8)', border: '1px solid var(--panel-border)', padding: '10px', color: '#fff', borderRadius: '8px' }}/>
            </div>

            {docLoginError && <p style={{ color: 'var(--danger)', fontSize: '0.85rem' }}>{docLoginError}</p>}
            
            <button className="touch-btn touch-btn-primary" type="submit" style={{ background: 'var(--accent)' }}>Login</button>
            <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)', textAlign: 'center' }}>Authorized personnel credentials required.</span>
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
                {!isRemoteCameraOn ? (
                  <div style={{ width: '100%', height: '100%', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', background: '#020617', color: '#64748b' }}>
                    <span style={{ fontSize: '3rem', marginBottom: '10px' }}>📹✕</span>
                    <span style={{ fontSize: '0.95rem', fontWeight: 600 }}>Patient's camera is off</span>
                  </div>
                ) : remoteVideoSim ? (
                  <canvas ref={remoteCanvasRef} width="640" height="480" style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}></canvas>
                ) : (
                  <video ref={remoteVideoRef} autoPlay playsInline muted={isRemoteMuted} style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}></video>
                )}

                <div style={{ position: 'absolute', bottom: '15px', right: '15px', width: '130px', height: '100px', borderRadius: '8px', border: '2px solid var(--accent)', overflow: 'hidden', zIndex: 10, background: '#000' }}>
                  {!isCameraOn ? (
                    <div style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#090d16', color: '#64748b', fontSize: '0.75rem' }}>
                      Camera Off
                    </div>
                  ) : localVideoSim ? (
                    <canvas ref={localCanvasRef} width="160" height="120" style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}></canvas>
                  ) : (
                    <video ref={localVideoRef} autoPlay muted playsInline style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}></video>
                  )}
                </div>

                <div style={{ position: 'absolute', top: '15px', left: '15px', background: 'rgba(15,23,42,0.6)', padding: '6px 12px', borderRadius: '8px', fontSize: '0.85rem', display: 'flex', alignItems: 'center', gap: '6px' }}>
                  Patient: <strong>{activeConsultation.patient_id}</strong>
                  {isRemoteMuted && <span style={{ color: '#ef4444', fontSize: '0.8rem', fontWeight: 'bold' }}>🎙️✕ Muted</span>}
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
            <strong>Doctor Portal Mode</strong>. Practice ethical medicine guidelines. Only verified doctors can receive queues.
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
    <div style={{ position: 'relative', width: '100%', height: '100%', display: 'flex', justifyContent: 'center', alignItems: 'center' }}>
      
      <div className="vending-cabinet" style={{ position: 'relative', width: '100%', maxWidth: '1024px' }}>
        {screen !== 'opening' && screen !== 'welcome' && (
          <header className="machine-header">
            <div className="brand" onClick={() => { handleReturnHome(); navigateTo('/'); }} style={{ cursor: 'pointer' }}>
              {currentPath === '/' && (
                <><span>🏥</span> AI-Based Smart Medical Vending Machine</>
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
              <>
                {screen !== 'welcome' && screen !== 'completion' && screen !== 'dispensing' && (
                  <div style={{ display: 'flex', gap: '6px', alignItems: 'center' }}>
                    <button
                      type="button"
                      className={`touch-btn ${language === 'en' ? 'touch-btn-primary' : 'touch-btn-secondary'}`}
                      style={{ padding: '4px 10px', fontSize: '0.8rem', borderRadius: '999px', minHeight: 'auto' }}
                      onClick={() => setLanguage('en')}
                      title="English"
                    >
                      EN
                    </button>
                    <button
                      type="button"
                      className={`touch-btn ${language === 'kn' ? 'touch-btn-primary' : 'touch-btn-secondary'}`}
                      style={{ padding: '4px 10px', fontSize: '0.8rem', borderRadius: '999px', minHeight: 'auto' }}
                      onClick={() => setLanguage('kn')}
                      title="Kannada"
                    >
                      ಕನ್ನಡ
                    </button>
                    <button
                      type="button"
                      className={`touch-btn ${language === 'hi' ? 'touch-btn-primary' : 'touch-btn-secondary'}`}
                      style={{ padding: '4px 10px', fontSize: '0.8rem', borderRadius: '999px', minHeight: 'auto' }}
                      onClick={() => setLanguage('hi')}
                      title="Hindi"
                    >
                      हिन्दी
                    </button>
                  </div>
                )}

                {screen !== 'welcome' && screen !== 'dispensing' && (
                  <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                    {/* 1. Go Back Button: goes 1 step back in the flow */}
                    <button
                      onClick={handleStepBack}
                      className="touch-btn touch-btn-secondary"
                      style={{
                        padding: '6px 14px',
                        fontSize: '0.85rem',
                        fontWeight: 600,
                        borderRadius: '999px',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '6px',
                        cursor: 'pointer'
                      }}
                      aria-label={t('go_back')}
                      title={t('go_back')}
                    >
                      <span>⬅</span>
                      <span>{t('go_back')}</span>
                    </button>

                    {/* 2. Start Over Button: goes directly back to the welcome/home screen */}
                    <button
                      onClick={handleReturnHome}
                      className="touch-btn touch-btn-secondary"
                      style={{
                        padding: '6px 14px',
                        fontSize: '0.85rem',
                        fontWeight: 600,
                        background: 'rgba(239, 68, 68, 0.15)',
                        border: '1px solid rgba(239, 68, 68, 0.35)',
                        color: '#fca5a5',
                        borderRadius: '999px',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '6px',
                        cursor: 'pointer'
                      }}
                      aria-label={t('start_over_btn')}
                      title={t('start_over_btn')}
                    >
                      <span>🏠</span>
                      <span>{t('start_over_btn')}</span>
                    </button>
                  </div>
                )}

              </>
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
        )}

        <main className="machine-screen" style={screen === 'opening' ? { padding: 0 } : undefined}>
          {currentPath === '/' && (
            <>
              {screen === 'opening' && renderOpening()}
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
            <span>⚙️ System Calibration Panel</span>
            <button style={{ background: 'none', border: 'none', color: '#fff', fontSize: '1rem', cursor: 'pointer' }} onClick={() => setShowDemoPanel(false)}>✕</button>
          </div>
          
          <div className="demo-toggle-row">
            <span>Presence Detection Sensor:</span>
            <button className={`touch-btn ${personDetected ? 'touch-btn-primary' : 'touch-btn-secondary'}`} style={{ padding: '4px 8px', fontSize: '0.75rem' }}
                    onClick={() => handleToggleState('person_detected', personDetected)}>
              {personDetected ? 'ACTIVE' : 'STANDBY'}
            </button>
          </div>

          <div className="demo-toggle-row">
            <span>Telemedicine Gateway Status:</span>
            <button className={`touch-btn ${doctorOnline ? 'touch-btn-primary' : 'touch-btn-secondary'}`} style={{ padding: '4px 8px', fontSize: '0.75rem' }}
                    onClick={() => handleToggleState('doctor_online', doctorOnline)}>
              {doctorOnline ? 'ONLINE' : 'OFFLINE'}
            </button>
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

      {/* Password Prompt Modal (Opened by clicking footer shield or secret trigger) */}
      {showExitModal && (
        <div style={{
          position: 'fixed',
          top: 0, left: 0, right: 0, bottom: 0,
          background: 'rgba(5, 12, 22, 0.92)',
          backdropFilter: 'blur(12px)',
          WebkitBackdropFilter: 'blur(12px)',
          zIndex: 99999,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          padding: '24px',
          animation: 'fadeIn 0.25s ease-out'
        }}>
          <form
            onSubmit={handleExitPasswordSubmit}
            style={{
              background: 'rgba(15, 23, 42, 0.95)',
              border: '1px solid rgba(56, 189, 248, 0.35)',
              borderRadius: '16px',
              padding: '28px 32px',
              maxWidth: '420px',
              width: '100%',
              textAlign: 'center',
              boxShadow: '0 25px 60px rgba(0, 0, 0, 0.85)'
            }}
          >
            <div style={{ fontSize: '2.8rem', marginBottom: '8px' }}>🔐</div>
            <h3 style={{ fontSize: '1.4rem', fontWeight: 700, color: '#f8fafc', marginBottom: '8px' }}>
              Staff Kiosk Exit
            </h3>
            <p style={{ fontSize: '0.88rem', color: '#94a3b8', marginBottom: '18px' }}>
              Enter administrator password to exit kiosk mode:
            </p>
            <input
              type="password"
              autoFocus
              placeholder="Enter PIN (e.g. 1234)..."
              value={exitPasswordInput}
              onChange={(e) => {
                setExitPasswordInput(e.target.value);
                setExitError('');
              }}
              style={{
                width: '100%',
                padding: '12px 16px',
                borderRadius: '8px',
                background: 'rgba(0, 0, 0, 0.6)',
                border: exitError ? '1px solid #ef4444' : '1px solid rgba(56, 189, 248, 0.4)',
                color: '#fff',
                fontSize: '1.1rem',
                marginBottom: '10px',
                textAlign: 'center',
                letterSpacing: '4px',
                outline: 'none'
              }}
            />
            {exitError && (
              <div style={{ color: '#ef4444', fontSize: '0.85rem', marginBottom: '12px', fontWeight: 600 }}>
                {exitError}
              </div>
            )}
            <div style={{ display: 'flex', gap: '10px', justifyContent: 'center', marginTop: '10px' }}>
              <button
                type="submit"
                className="touch-btn touch-btn-primary glow-effect"
                style={{ padding: '10px 24px', fontSize: '0.95rem', fontWeight: 700, borderRadius: '999px' }}
              >
                Exit Kiosk ➔
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowExitModal(false);
                  setExitPasswordInput('');
                  setExitError('');
                }}
                className="touch-btn touch-btn-secondary"
                style={{ padding: '10px 20px', fontSize: '0.95rem', borderRadius: '999px' }}
              >
                Cancel
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Secret Exit Confirmation Screen */}
      {exitNotification && (
        <div style={{
          position: 'fixed',
          top: 0,
          left: 0,
          right: 0,
          bottom: 0,
          background: 'rgba(5, 12, 22, 0.94)',
          backdropFilter: 'blur(16px)',
          WebkitBackdropFilter: 'blur(16px)',
          zIndex: 99999,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          color: '#ffffff',
          textAlign: 'center',
          padding: '24px',
          animation: 'fadeIn 0.3s ease-out'
        }}>
          <div style={{
            fontSize: '3.5rem',
            marginBottom: '14px',
            filter: 'drop-shadow(0 0 20px rgba(34, 211, 238, 0.5))'
          }}>
            🔓
          </div>
          <h2 style={{
            fontSize: '2.2rem',
            fontWeight: 800,
            marginBottom: '10px',
            color: '#22d3ee',
            letterSpacing: '0.5px'
          }}>
            Kiosk Unlocked
          </h2>
          <p style={{
            color: '#94a3b8',
            fontSize: '1.05rem',
            maxWidth: '480px',
            lineHeight: 1.5,
            marginBottom: '28px'
          }}>
            Secret admin passphrase accepted. Fullscreen mode has been released. You can close this window or return to the kiosk interface.
          </p>
          <div style={{ display: 'flex', gap: '14px', flexWrap: 'wrap', justifyContent: 'center' }}>
            <button
              onClick={() => window.close()}
              className="touch-btn touch-btn-primary glow-effect"
              style={{
                padding: '12px 30px',
                fontSize: '1rem',
                fontWeight: 700,
                borderRadius: '999px',
                cursor: 'pointer'
              }}
            >
              Close Window Now ✕
            </button>
            <button
              onClick={() => {
                setExitNotification(false);
                navigateTo('/admin');
              }}
              className="touch-btn touch-btn-secondary"
              style={{
                padding: '12px 24px',
                fontSize: '1rem',
                fontWeight: 600,
                borderRadius: '999px',
                cursor: 'pointer'
              }}
            >
              Open Admin Dashboard ⚙️
            </button>
            <button
              onClick={() => setExitNotification(false)}
              className="touch-btn touch-btn-secondary"
              style={{
                padding: '12px 24px',
                fontSize: '1rem',
                fontWeight: 600,
                borderRadius: '999px',
                cursor: 'pointer'
              }}
            >
              Return to Kiosk ➔
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

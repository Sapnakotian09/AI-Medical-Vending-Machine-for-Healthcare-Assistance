const BASE_URL = '/api';

export const apiService = {
  async getHealth() {
    const response = await fetch(`${BASE_URL}/health`);
    if (!response.ok) throw new Error("Health check failed");
    return response.json();
  },

  async sendChatMessage(message, language = 'en') {
    const response = await fetch(`${BASE_URL}/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message, language })
    });
    if (!response.ok) throw new Error("Chat request failed");
    return response.json();
  },

  async explainPrescription(medicineName, instructions, dosage, duration, language = 'en') {
    const params = new URLSearchParams({
      medicine_name: medicineName,
      instructions,
      dosage,
      duration,
      language
    });
    const response = await fetch(`${BASE_URL}/chat/explain?${params}`, {
      method: 'POST'
    });
    if (!response.ok) throw new Error("Prescription explanation failed");
    return response.json();
  },

  async getProducts() {
    const response = await fetch(`${BASE_URL}/products`);
    if (!response.ok) throw new Error("Products retrieval failed");
    return response.json();
  },

  // ==================================================
  // TELEMEDICINE & AVAILABLE DOCTOR SERVICE APIS
  // ==================================================

  async doctorLogin(username, password) {
    const response = await fetch(`${BASE_URL}/doctor/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password })
    });
    if (!response.ok) {
      const err = await response.json();
      throw new Error(err.detail || "Doctor login failed");
    }
    return response.json();
  },

  async getAvailableDoctors() {
    const response = await fetch(`${BASE_URL}/doctors/available`);
    if (!response.ok) throw new Error("Retrieving available doctors failed");
    return response.json();
  },

  async updateDoctorStatus(doctor_id, online_status, availability_status) {
    const response = await fetch(`${BASE_URL}/doctors/status`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ doctor_id, online_status, availability_status })
    });
    if (!response.ok) throw new Error("Updating doctor availability status failed");
    return response.json();
  },

  async requestConsultation(patient_id, symptoms, language = 'en') {
    const response = await fetch(`${BASE_URL}/consultations/request`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ patient_id, symptoms, language })
    });
    if (!response.ok) throw new Error("Consultation request failed");
    return response.json();
  },

  async getPendingConsultations(doctor_id = null) {
    const params = doctor_id ? `?doctor_id=${doctor_id}` : '';
    const response = await fetch(`${BASE_URL}/consultations/pending${params}`);
    if (!response.ok) throw new Error("Pending consultations retrieval failed");
    return response.json();
  },

  async acceptConsultation(consultation_id, doctor_id) {
    const response = await fetch(`${BASE_URL}/consultations/${consultation_id}/accept?doctor_id=${doctor_id}`, {
      method: 'POST'
    });
    if (!response.ok) throw new Error("Accepting consultation failed");
    return response.json();
  },

  async getConsultation(consultation_id) {
    const response = await fetch(`${BASE_URL}/consultations/${consultation_id}`);
    if (!response.ok) throw new Error("Consultation details retrieval failed");
    return response.json();
  },

  async endConsultation(consultation_id) {
    const response = await fetch(`${BASE_URL}/consultations/${consultation_id}/end`, {
      method: 'POST'
    });
    if (!response.ok) throw new Error("Ending consultation failed");
    return response.json();
  },

  async submitNewPrescription(prescription) {
    const response = await fetch(`${BASE_URL}/prescriptions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(prescription)
    });
    if (!response.ok) throw new Error("Submitting new prescription failed");
    return response.json();
  },

  async getPrescription(prescription_id) {
    const response = await fetch(`${BASE_URL}/prescriptions/${prescription_id}`);
    if (!response.ok) throw new Error("Prescription details retrieval failed");
    return response.json();
  },

  async getPrescriptionByConsultation(consultation_id) {
    const response = await fetch(`${BASE_URL}/prescriptions/consultation/${consultation_id}`);
    if (!response.ok) throw new Error("Prescription details retrieval failed");
    return response.json();
  },

  async explainNewPrescription(prescription_id, language = 'en') {
    const response = await fetch(`${BASE_URL}/prescriptions/${prescription_id}/explain?language=${language}`, {
      method: 'POST'
    });
    if (!response.ok) throw new Error("AI prescription explanation failed");
    return response.json();
  },

  async createPayment(order_id, amount, product_name, prescription_id) {
    const response = await fetch(`${BASE_URL}/payments/create`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ order_id, amount, product_name, prescription_id })
    });
    if (!response.ok) throw new Error("Initiating transaction payment failed");
    return response.json();
  },

  async verifyPayment(order_id, transaction_reference = null) {
    const response = await fetch(`${BASE_URL}/payments/verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ order_id, transaction_reference })
    });
    if (!response.ok) throw new Error("Verifying transaction payment failed");
    return response.json();
  },

  // ==================================================
  // LEGACY/COMPATIBILITY APIS
  // ==================================================

  async submitDoctorRequest(patientId, language, symptoms, chatHistory) {
    const response = await fetch(`${BASE_URL}/doctor/request`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        patient_id: patientId,
        language,
        symptoms,
        chat_history: chatHistory
      })
    });
    if (!response.ok) throw new Error("Doctor request submission failed");
    return response.json();
  },

  async getDoctorRequests() {
    const response = await fetch(`${BASE_URL}/doctor/requests`);
    if (!response.ok) throw new Error("Doctor requests retrieval failed");
    return response.json();
  },

  async getDoctorRequest(requestId) {
    const response = await fetch(`${BASE_URL}/doctor/request/${requestId}`);
    if (!response.ok) throw new Error("Request retrieval failed");
    return response.json();
  },

  async submitPrescription(prescription) {
    const response = await fetch(`${BASE_URL}/doctor/prescription`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(prescription)
    });
    if (!response.ok) throw new Error("Prescription submission failed");
    return response.json();
  },

  async getPrescriptionByRequest(requestId) {
    const response = await fetch(`${BASE_URL}/prescription/request/${requestId}`);
    if (!response.ok) throw new Error("Prescription retrieval failed");
    return response.json();
  },

  async simulatePayment(orderId, amount, status) {
    const response = await fetch(`${BASE_URL}/payment/simulate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ order_id: orderId, amount, status })
    });
    if (!response.ok) throw new Error("Payment simulation failed");
    return response.json();
  },

  async dispenseProduct(orderId, slotId) {
    const response = await fetch(`${BASE_URL}/dispense`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ order_id: orderId, slot_id: slotId })
    });
    if (!response.ok) {
      const err = await response.json();
      throw new Error(err.detail || "Dispensing execution failed");
    }
    return response.json();
  },

  async getTransactions() {
    const response = await fetch(`${BASE_URL}/transactions`);
    if (!response.ok) throw new Error("Transactions retrieval failed");
    return response.json();
  },

  async updateInventory(slotId, stock, price) {
    const response = await fetch(`${BASE_URL}/admin/inventory`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ slot_id: slotId, stock: Number(stock), price: Number(price) })
    });
    if (!response.ok) throw new Error("Inventory update failed");
    return response.json();
  },

  async updateSystemState(key, value) {
    const response = await fetch(`${BASE_URL}/admin/system/state`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ key, value })
    });
    if (!response.ok) throw new Error("System state update failed");
    return response.json();
  }
};

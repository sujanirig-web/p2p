// UI and signaling logic with individual save and clear
let socket;
let myPeerId;
let currentRole = null;
let currentRoom = null;
let peerId = null;
let peers = {};

// DOM elements
const modeSelection = document.getElementById('modeSelection');
const senderUI = document.getElementById('senderUI');
const receiverUI = document.getElementById('receiverUI');
const sendModeBtn = document.getElementById('sendModeBtn');
const receiveModeBtn = document.getElementById('receiveModeBtn');
const roomCodeSpan = document.getElementById('roomCode');
const copyCodeBtn = document.getElementById('copyCodeBtn');
const receiveCodeInput = document.getElementById('receiveCodeInput');
const connectReceiveBtn = document.getElementById('connectReceiveBtn');
const sendArea = document.getElementById('sendArea');
const receiveArea = document.getElementById('receiveArea');
const statusMsg = document.getElementById('statusMessage');

const dropZone = document.getElementById('dropZone');
const fileInput = document.getElementById('fileInput');
const saveAllBtn = document.getElementById('saveAllBtn');
const saveAllIndividualBtn = document.getElementById('saveAllIndividualBtn');
const clearReceivedBtn = document.getElementById('clearReceivedBtn');

socket = io();

socket.on('connect', () => {
  console.log('Connected to signaling server, id:', socket.id);
  myPeerId = socket.id;
  statusMsg.textContent = '';
});

socket.on('receiver-joined', (receiverSocketId) => {
  if (currentRole === 'sender' && currentRoom) {
    peerId = receiverSocketId;
    statusMsg.textContent = '✅ Receiver connected! You can now send files.';
    sendArea.style.display = 'block';
    window.webrtc.initPeerConnection(peerId);
    window.webrtc.createOffer(peerId);
    peers[peerId] = { connected: false };
  }
});

socket.on('room-created', ({ room, senderId }) => {
  if (currentRole === 'receiver' && currentRoom === room) {
    peerId = senderId;
    statusMsg.textContent = 'Connected to sender. Waiting for files...';
    receiveArea.style.display = 'block';
    window.webrtc.initPeerConnection(peerId);
  }
});

socket.on('offer', async ({ from, offer }) => {
  if (currentRole === 'receiver' && from === peerId) {
    await window.webrtc.createAnswer(from, offer);
    peers[from] = { connected: false };
  }
});

socket.on('answer', async ({ from, answer }) => {
  if (currentRole === 'sender' && from === peerId) {
    await window.webrtc.setRemotePeer(from, answer);
    peers[from].connected = true;
    statusMsg.textContent = '✅ Connection established. Drag files to send.';
  }
});

socket.on('ice-candidate', ({ from, candidate }) => {
  if ((currentRole === 'sender' && from === peerId) || (currentRole === 'receiver' && from === peerId)) {
    window.webrtc.handleIceCandidate(candidate);
  }
});

socket.on('peer-left', () => {
  if (currentRole === 'sender') {
    statusMsg.textContent = '❌ Receiver disconnected. Refresh to start over.';
    sendArea.style.display = 'none';
  } else if (currentRole === 'receiver') {
    statusMsg.textContent = '❌ Sender disconnected.';
    receiveArea.style.display = 'none';
  }
});

// Sender mode
sendModeBtn.addEventListener('click', () => {
  currentRole = 'sender';
  modeSelection.style.display = 'none';
  senderUI.style.display = 'block';
  const code = Math.floor(1000 + Math.random() * 9000).toString();
  currentRoom = code;
  roomCodeSpan.textContent = code;
  socket.emit('register-sender', { room: currentRoom });
  statusMsg.textContent = 'Waiting for receiver to enter this code...';
});

copyCodeBtn.addEventListener('click', () => {
  navigator.clipboard.writeText(currentRoom);
  statusMsg.textContent = 'Code copied!';
  setTimeout(() => statusMsg.textContent = '', 2000);
});

// Receiver mode
receiveModeBtn.addEventListener('click', () => {
  currentRole = 'receiver';
  modeSelection.style.display = 'none';
  receiverUI.style.display = 'block';
});

connectReceiveBtn.addEventListener('click', () => {
  const code = receiveCodeInput.value.trim();
  if (!code || code.length !== 4 || isNaN(code)) {
    statusMsg.textContent = 'Please enter a valid 4-digit code.';
    return;
  }
  currentRoom = code;
  socket.emit('join-as-receiver', { room: currentRoom });
  statusMsg.textContent = 'Connecting to sender...';
});

// File sending (multiple)
function sendMultipleFiles(files) {
  if (!peerId || !peers[peerId] || !peers[peerId].connected) {
    statusMsg.textContent = 'No active connection. Wait for receiver.';
    return;
  }
  for (const file of files) window.webrtc.sendFile(file);
  const sendDiv = document.getElementById('sendProgress');
  if (sendDiv) {
    sendDiv.style.display = 'block';
    const info = document.createElement('div');
    info.textContent = `📦 Queued ${files.length} file(s)`;
    info.style.cssText = 'font-size:0.8rem; margin-bottom:8px; color:#2c7a4d;';
    sendDiv.prepend(info);
    setTimeout(() => info.remove(), 3000);
  }
}

if (dropZone) {
  dropZone.addEventListener('dragover', (e) => { e.preventDefault(); dropZone.classList.add('drag-over'); });
  dropZone.addEventListener('dragleave', () => dropZone.classList.remove('drag-over'));
  dropZone.addEventListener('drop', (e) => {
    e.preventDefault();
    dropZone.classList.remove('drag-over');
    const files = Array.from(e.dataTransfer.files);
    if (files.length) sendMultipleFiles(files);
  });
  dropZone.addEventListener('click', () => fileInput.click());
}
if (fileInput) {
  fileInput.addEventListener('change', (e) => {
    const files = Array.from(e.target.files);
    if (files.length) sendMultipleFiles(files);
  });
}

// Save All (ZIP) with auto-clear
if (saveAllBtn) {
  saveAllBtn.addEventListener('click', async () => {
    const files = window.webrtc.getReceivedFiles();
    if (!files.length) { alert('No received files to save.'); return; }
    const zip = new JSZip();
    for (const file of files) zip.file(file.name, file.blob);
    const zipBlob = await zip.generateAsync({ type: 'blob' });
    const url = URL.createObjectURL(zipBlob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `received_files_${Date.now()}.zip`;
    a.click();
    URL.revokeObjectURL(url);
    window.webrtc.clearStoredFiles();
    statusMsg.textContent = 'Files saved as ZIP and cleared from memory.';
    setTimeout(() => statusMsg.textContent = '', 3000);
  });
}

// Save All (Individual)
if (saveAllIndividualBtn) {
  saveAllIndividualBtn.addEventListener('click', async () => {
    const files = window.webrtc.getReceivedFiles();
    if (!files.length) { alert('No received files to save.'); return; }
    statusMsg.textContent = `Saving ${files.length} file(s) individually...`;
    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      const url = URL.createObjectURL(file.blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = file.name;
      a.click();
      URL.revokeObjectURL(url);
      await new Promise(resolve => setTimeout(resolve, 300));
    }
    statusMsg.textContent = 'All files saved individually.';
    setTimeout(() => statusMsg.textContent = '', 3000);
  });
}

// Clear button
if (clearReceivedBtn) {
  clearReceivedBtn.addEventListener('click', () => {
    window.webrtc.clearStoredFiles();
    statusMsg.textContent = 'Received files cleared from memory.';
    setTimeout(() => statusMsg.textContent = '', 2000);
  });
}
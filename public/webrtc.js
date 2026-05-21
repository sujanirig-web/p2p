// WebRTC logic with multi-file queue, save all (ZIP & individual), gallery save, and memory management
let peerConnection = null;
let dataChannel = null;
let currentPeerId = null;

let fileSendQueue = [];
let isSending = false;
let currentFileMetadata = null;
let currentFileBlob = null;
let currentFileOffset = 0;

let receiveBuffer = [];
let receiveMetadata = null;
let receiveOffset = 0;

window.receivedFiles = []; // { name, blob, type }

window.webrtc = {
  initPeerConnection,
  createOffer,
  createAnswer,
  handleIceCandidate,
  sendFile,
  setRemotePeer,
  getReceivedFiles: () => window.receivedFiles,
  clearStoredFiles
};

const config = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' }
  ]
};

function initPeerConnection(peerId) {
  if (peerConnection) peerConnection.close();
  currentPeerId = peerId;
  peerConnection = new RTCPeerConnection(config);
  
  dataChannel = peerConnection.createDataChannel('fileTransfer');
  setupDataChannelHandlers(dataChannel);
  
  peerConnection.ondatachannel = (event) => {
    dataChannel = event.channel;
    setupDataChannelHandlers(dataChannel);
  };
  
  peerConnection.onicecandidate = (event) => {
    if (event.candidate) {
      socket.emit('ice-candidate', { to: currentPeerId, candidate: event.candidate });
    }
  };
  return peerConnection;
}

function setupDataChannelHandlers(channel) {
  channel.binaryType = 'arraybuffer';
  channel.onopen = () => {
    console.log('✅ Data channel open');
    const sendDiv = document.getElementById('sendProgress');
    if (sendDiv) sendDiv.style.display = 'block';
  };
  channel.onclose = () => console.log('Data channel closed');
  channel.onerror = (err) => console.error('Data channel error', err);
  channel.onmessage = (event) => handleReceivedData(event.data);
}

// ========== Sending ==========
async function sendFile(file) {
  if (!dataChannel || dataChannel.readyState !== 'open') {
    alert('No active peer connection.');
    return false;
  }
  fileSendQueue.push(file);
  updateQueueUI();
  processSendQueue();
  return true;
}

function processSendQueue() {
  if (isSending || fileSendQueue.length === 0) return;
  const file = fileSendQueue.shift();
  startSendingFile(file);
}

function startSendingFile(file) {
  isSending = true;
  currentFileMetadata = { name: file.name, size: file.size, type: file.type };
  currentFileBlob = file;
  currentFileOffset = 0;
  const metaBuffer = new TextEncoder().encode(JSON.stringify(currentFileMetadata));
  dataChannel.send(metaBuffer);
  sendNextFileChunk();
}

function sendNextFileChunk() {
  if (!currentFileBlob) return;
  const chunkSize = 64 * 1024;
  const slice = currentFileBlob.slice(currentFileOffset, currentFileOffset + chunkSize);
  const reader = new FileReader();
  reader.onload = (e) => {
    dataChannel.send(e.target.result);
    currentFileOffset += chunkSize;
    const percent = (currentFileOffset / currentFileMetadata.size) * 100;
    updateSendProgress(currentFileMetadata.name, percent);
    if (currentFileOffset < currentFileMetadata.size) {
      sendNextFileChunk();
    } else {
      console.log(`Sent: ${currentFileMetadata.name}`);
      updateSendProgress(currentFileMetadata.name, 100);
      isSending = false;
      currentFileMetadata = null;
      currentFileBlob = null;
      processSendQueue();
    }
  };
  reader.onerror = () => { isSending = false; processSendQueue(); };
  reader.readAsArrayBuffer(slice);
}

function updateSendProgress(filename, percent) {
  const container = document.getElementById('sendProgress');
  if (!container) return;
  const safeId = filename.replace(/[^a-z0-9]/gi, '_');
  let div = document.getElementById(`progress-${safeId}`);
  if (!div) {
    div = document.createElement('div');
    div.className = 'file-progress-item';
    div.id = `progress-${safeId}`;
    div.innerHTML = `
      <span>📄 ${filename}</span>
      <div class="progress-bar-container"><div class="progress-bar-fill" style="width:0%"></div></div>
      <span class="progress-percent">0%</span>
    `;
    container.appendChild(div);
  }
  const fill = div.querySelector('.progress-bar-fill');
  const span = div.querySelector('.progress-percent');
  if (fill) fill.style.width = percent + '%';
  if (span) span.textContent = Math.round(percent) + '%';
  if (percent >= 100) setTimeout(() => div.remove(), 2000);
}

function updateQueueUI() {
  const q = document.getElementById('queueCount');
  if (q) q.textContent = fileSendQueue.length;
}

// ========== Receiving ==========
function handleReceivedData(data) {
  if (!receiveMetadata) {
    try {
      const metadata = JSON.parse(new TextDecoder().decode(data));
      receiveMetadata = metadata;
      receiveBuffer = [];
      receiveOffset = 0;
      showReceiveNotification(metadata);
      const recvProgressDiv = document.getElementById('receiveProgress');
      if (recvProgressDiv) recvProgressDiv.style.display = 'block';
    } catch (e) { console.error('Metadata parse error', e); }
    return;
  }
  
  receiveBuffer.push(data);
  receiveOffset += data.byteLength;
  const percent = (receiveOffset / receiveMetadata.size) * 100;
  updateReceiveProgress(receiveMetadata.name, percent);
  
  if (receiveOffset >= receiveMetadata.size) {
    const blob = new Blob(receiveBuffer, { type: receiveMetadata.type });
    window.receivedFiles.push({ 
      name: receiveMetadata.name, 
      blob: blob,
      type: receiveMetadata.type 
    });
    
    // Auto-download individually (legacy)
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = receiveMetadata.name;
    a.click();
    URL.revokeObjectURL(url);
    
    console.log(`Received & stored: ${receiveMetadata.name}`);
    resetReceiveState();
    
    // Show all buttons if at least one file
    const saveAllBtn = document.getElementById('saveAllBtn');
    const saveAllIndividualBtn = document.getElementById('saveAllIndividualBtn');
    const clearBtn = document.getElementById('clearReceivedBtn');
    if (window.receivedFiles.length > 0) {
      if (saveAllBtn) saveAllBtn.style.display = 'block';
      if (saveAllIndividualBtn) saveAllIndividualBtn.style.display = 'block';
      if (clearBtn) clearBtn.style.display = 'block';
    }
  }
}

function showReceiveNotification(metadata) {
  const list = document.getElementById('receiveList');
  if (list.querySelector('.placeholder')) list.innerHTML = '';
  const div = document.createElement('div');
  div.className = 'file-received';
  
  const fileSizeKB = (metadata.size / 1024).toFixed(1);
  const isImage = metadata.type.startsWith('image/');
  const isVideo = metadata.type.startsWith('video/');
  
  let buttonsHtml = `<button class="save-single-btn">💾 Download</button>`;
  if (isImage || isVideo) {
    buttonsHtml += `<button class="save-gallery-btn">🖼️ Save to Gallery</button>`;
  }
  
  div.innerHTML = `
    <span>📄 ${metadata.name} (${fileSizeKB} KB)</span>
    <div class="file-buttons">
      ${buttonsHtml}
    </div>
  `;
  
  // Download button (auto-download as before)
  div.querySelector('.save-single-btn').onclick = () => {
    const fileObj = window.receivedFiles.find(f => f.name === metadata.name);
    if (fileObj) {
      const url = URL.createObjectURL(fileObj.blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = fileObj.name;
      a.click();
      URL.revokeObjectURL(url);
    } else {
      alert('File not found in memory. Try saving via "Save All" buttons.');
    }
  };
  
  // Save to Gallery button (opens in new tab for long-press)
  if (isImage || isVideo) {
    div.querySelector('.save-gallery-btn').onclick = () => {
      const fileObj = window.receivedFiles.find(f => f.name === metadata.name);
      if (fileObj) {
        const url = URL.createObjectURL(fileObj.blob);
        const newWindow = window.open();
        if (newWindow) {
          const isImageFile = fileObj.type.startsWith('image/');
          newWindow.document.write(`
            <html>
              <head><title>Save to Gallery</title></head>
              <body style="display:flex; justify-content:center; align-items:center; min-height:100vh; margin:0; background:#000;">
                ${isImageFile ? `<img src="${url}" style="max-width:100%; max-height:100%;" alt="${fileObj.name}">` : `
                  <video controls autoplay style="max-width:100%; max-height:100%;">
                    <source src="${url}" type="${fileObj.type}">
                    Your browser does not support the video tag.
                  </video>
                `}
                <p style="position:fixed; bottom:20px; left:0; right:0; text-align:center; color:#fff; background:rgba(0,0,0,0.7); padding:8px; margin:0;">
                  📱 Long-press (mobile) or right-click (desktop) and choose "Save Image" / "Save Video"
                </p>
              </body>
            </html>
          `);
        } else {
          if (navigator.share) {
            navigator.share({
              title: fileObj.name,
              files: [new File([fileObj.blob], fileObj.name, { type: fileObj.blob.type })]
            }).catch(console.error);
          } else {
            alert('Your browser cannot open new tabs. Please use the Download button.');
          }
        }
        setTimeout(() => URL.revokeObjectURL(url), 60000);
      } else {
        alert('File not found in memory.');
      }
    };
  }
  
  list.appendChild(div);
}

function updateReceiveProgress(filename, percent) {
  const container = document.getElementById('receiveProgress');
  if (!container) return;
  const safeId = `recv-${filename.replace(/[^a-z0-9]/gi, '_')}`;
  let div = document.getElementById(safeId);
  if (!div) {
    div = document.createElement('div');
    div.id = safeId;
    div.className = 'file-progress-item';
    div.innerHTML = `
      <span>⬇️ ${filename}</span>
      <div class="progress-bar-container"><div class="progress-bar-fill" style="width:0%"></div></div>
      <span class="progress-percent">0%</span>
    `;
    container.appendChild(div);
  }
  const fill = div.querySelector('.progress-bar-fill');
  const span = div.querySelector('.progress-percent');
  if (fill) fill.style.width = percent + '%';
  if (span) span.textContent = Math.round(percent) + '%';
  if (percent >= 100) setTimeout(() => div.remove(), 2000);
}

function resetReceiveState() {
  receiveMetadata = null;
  receiveBuffer = [];
  receiveOffset = 0;
  const recvProgressDiv = document.getElementById('receiveProgress');
  if (recvProgressDiv) {
    recvProgressDiv.innerHTML = '';
    recvProgressDiv.style.display = 'none';
  }
}

function clearStoredFiles() {
  window.receivedFiles = [];
  const list = document.getElementById('receiveList');
  if (list) list.innerHTML = '<div class="placeholder">Waiting for files...</div>';
  const saveAllBtn = document.getElementById('saveAllBtn');
  const saveAllIndividualBtn = document.getElementById('saveAllIndividualBtn');
  const clearBtn = document.getElementById('clearReceivedBtn');
  if (saveAllBtn) saveAllBtn.style.display = 'none';
  if (saveAllIndividualBtn) saveAllIndividualBtn.style.display = 'none';
  if (clearBtn) clearBtn.style.display = 'none';
  console.log('Cleared all received files from memory');
}

// ========== Signaling ==========
async function createOffer(peerId) {
  if (!peerConnection) initPeerConnection(peerId);
  const offer = await peerConnection.createOffer();
  await peerConnection.setLocalDescription(offer);
  socket.emit('offer', { to: peerId, offer });
}

async function createAnswer(peerId, offer) {
  if (!peerConnection) initPeerConnection(peerId);
  await peerConnection.setRemoteDescription(new RTCSessionDescription(offer));
  const answer = await peerConnection.createAnswer();
  await peerConnection.setLocalDescription(answer);
  socket.emit('answer', { to: peerId, answer });
}

async function handleIceCandidate(candidate) {
  try {
    if (peerConnection) await peerConnection.addIceCandidate(new RTCIceCandidate(candidate));
  } catch (e) { console.error('ICE error', e); }
}

function setRemotePeer(peerId, answer) {
  if (!peerConnection) initPeerConnection(peerId);
  peerConnection.setRemoteDescription(new RTCSessionDescription(answer));
}
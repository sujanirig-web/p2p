# P2P File Share – Multi‑file AirDrop Clone

A private, server‑light peer‑to‑peer file sharing web app.  
**Now with support for multiple file selection & queued transfers.**

- 📁 No file uploads to any server – pure WebRTC
- 🚀 Instant transfers over local network
- 📦 Send multiple files at once (drag & drop many)
- 📊 Per‑file progress bars and queue indicator
- 🔐 No signup, no tracking
- 📱 Responsive – works on mobile and desktop

## Quick Start

1. **Install dependencies**  
   `npm install`

2. **Run the server**  
   `npm start` (or `npm run dev` for auto‑restart)

3. **Open the app**  
   Visit `http://localhost:3000` on two devices on the same network (or two tabs on the same computer)

4. **Join the same room** (e.g., "lounge") on both devices

5. **Select multiple files** (drag & drop or click to browse) – they will be sent one after another

## How It Works

- **Signaling server** (Express + Socket.IO) only exchanges WebRTC connection info.
- **WebRTC DataChannel** transfers files directly between browsers.
- **Send queue** ensures files are transmitted sequentially without overlap.
- **STUN server** helps with NAT traversal on the same LAN.

## Testing Multiple Files

- Open two browser tabs on the same computer (or two different browsers).
- Join the same room.
- Drag 3–5 images or small files into the send area.
- Watch progress bars appear for each file on both sides.

## Customization

- Change STUN servers in `webrtc.js` if needed.
- Modify the UI in `style.css` and `index.html`.

## Requirements

- Node.js 14+
- Modern browser (Chrome, Firefox, Safari, Edge)

## License

MIT
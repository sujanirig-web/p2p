const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const path = require('path');

const app = express();
const server = http.createServer(app);
const io = new Server(server);

app.use(express.static(path.join(__dirname, 'public')));

const senderRooms = new Map(); // room -> sender socket id

io.on('connection', (socket) => {
  console.log(`User connected: ${socket.id}`);

  socket.on('register-sender', ({ room }) => {
    senderRooms.set(room, socket.id);
    socket.join(room);
    console.log(`Sender registered for room ${room}`);
  });

  socket.on('join-as-receiver', ({ room }) => {
    const senderId = senderRooms.get(room);
    if (!senderId) {
      socket.emit('error', 'Room not found or sender not available');
      return;
    }
    socket.join(room);
    socket.to(room).emit('receiver-joined', socket.id);
    socket.emit('room-created', { room, senderId });
    console.log(`Receiver joined room ${room}, sender ${senderId}`);
  });

  // WebRTC signaling
  socket.on('offer', ({ to, offer }) => {
    io.to(to).emit('offer', { from: socket.id, offer });
  });
  socket.on('answer', ({ to, answer }) => {
    io.to(to).emit('answer', { from: socket.id, answer });
  });
  socket.on('ice-candidate', ({ to, candidate }) => {
    io.to(to).emit('ice-candidate', { from: socket.id, candidate });
  });

  socket.on('disconnect', () => {
    console.log(`User disconnected: ${socket.id}`);
    for (const [room, id] of senderRooms.entries()) {
      if (id === socket.id) {
        senderRooms.delete(room);
        socket.to(room).emit('peer-left');
        break;
      }
    }
  });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
  console.log(`Server running on http://localhost:${PORT}`);
});
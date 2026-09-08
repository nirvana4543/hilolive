const express = require('express');
const http = require('http');
const path = require('path');
const { Server } = require('socket.io');

const app = express();
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: '*' } });

app.use(express.static(path.join(__dirname)));

app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'index.html'));
});

const rooms = new Map();

io.on('connection', (socket) => {
  socket.on('join-lobby', () => {
    socket.emit('rooms-list', Array.from(rooms.values()));
  });

  socket.on('create-room', (data) => {
    const roomId = `room-${Date.now()}`;
    const room = {
      id: roomId,
      name: data.name || 'Audio Room',
      language: data.language || 'English',
      topic: data.topic || 'General',
      hostId: socket.id,
      participants: []
    };
    rooms.set(roomId, room);
    socket.emit('room-created', { roomId });
    io.emit('rooms-list', Array.from(rooms.values()));
  });

  socket.on('join-room', ({ roomId, username }) => {
    const room = rooms.get(roomId);
    if (!room) return;

    socket.join(roomId);
    socket.roomId = roomId;
    socket.username = username;

    room.participants.push({ id: socket.id, name: username });

    // Notify other peers in the room to initiate WebRTC connection
    socket.to(roomId).emit('user-joined', { userId: socket.id, username });
    socket.emit('room-data', room);
    io.emit('rooms-list', Array.from(rooms.values()));
  });

  // WebRTC Signaling Relays
  socket.on('offer', ({ target, offer }) => {
    io.to(target).emit('offer', { sender: socket.id, offer });
  });

  socket.on('answer', ({ target, answer }) => {
    io.to(target).emit('answer', { sender: socket.id, answer });
  });

  socket.on('ice-candidate', ({ target, candidate }) => {
    io.to(target).emit('ice-candidate', { sender: socket.id, candidate });
  });

  socket.on('send-message', ({ roomId, message }) => {
    io.to(roomId).emit('receive-message', {
      sender: socket.username || 'Guest',
      text: message,
      time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    });
  });

  socket.on('disconnect', () => {
    if (socket.roomId && rooms.has(socket.roomId)) {
      const room = rooms.get(socket.roomId);
      room.participants = room.participants.filter(p => p.id !== socket.id);
      
      if (room.participants.length === 0) {
        rooms.delete(socket.roomId);
      } else {
        socket.to(socket.roomId).emit('user-left', { userId: socket.id });
      }
      io.emit('rooms-list', Array.from(rooms.values()));
    }
  });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => console.log(`BlueVoice running on port ${PORT}`));

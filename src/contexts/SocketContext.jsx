// src/contexts/SocketContext.jsx
import React, { createContext, useContext, useEffect, useState, useRef, useCallback } from 'react';
import { io } from 'socket.io-client';

const SocketContext = createContext();

// Stable for this page load; lets the host reclaim its room after a socket reconnect.
export const clientId = Math.random().toString(36).slice(2) + Date.now().toString(36);

export const useSocket = () => {
  const context = useContext(SocketContext);
  if (!context) {
    throw new Error('useSocket must be used within a SocketProvider');
  }
  return context;
};

export const SocketProvider = ({ children }) => {
  const [socket, setSocket] = useState(null);
  const [isConnected, setIsConnected] = useState(false);
  const [connectionError, setConnectionError] = useState(null);
  const offsetRef = useRef(0); // serverClock - localClock, in ms

  // Server clock estimate, shared by every device in a room.
  const serverNow = useCallback(() => Date.now() + offsetRef.current, []);

  useEffect(() => {
    const backendUrl = import.meta.env.VITE_BACKEND_URL || 'http://localhost:3000';

    const newSocket = io(backendUrl, {
      transports: ['websocket', 'polling'],
      reconnection: true,
      reconnectionDelay: 1000,
      timeout: 20000,
    });

    // NTP-style: offset = serverTime - midpoint of the round trip; keep the lowest-RTT sample.
    const syncClock = async () => {
      let bestRtt = Infinity;
      for (let i = 0; i < 5; i++) {
        try {
          const t0 = Date.now();
          const serverTime = await newSocket.timeout(2000).emitWithAck('time_sync');
          const t1 = Date.now();
          if (t1 - t0 < bestRtt) {
            bestRtt = t1 - t0;
            offsetRef.current = serverTime - (t0 + t1) / 2;
          }
        } catch {
          // timed out sample, skip it
        }
      }
    };

    // ponytail: re-sync every minute; local clocks drift only a few ms per minute.
    const clockInterval = setInterval(() => newSocket.connected && syncClock(), 60_000);

    newSocket.on('connect', () => {
      setIsConnected(true);
      setConnectionError(null);
      syncClock();
    });

    newSocket.on('disconnect', () => setIsConnected(false));

    newSocket.on('connect_error', (error) => {
      setConnectionError(error.message);
      setIsConnected(false);
    });

    setSocket(newSocket);

    return () => {
      clearInterval(clockInterval);
      newSocket.close();
    };
  }, []);

  return (
    <SocketContext.Provider value={{ socket, isConnected, connectionError, serverNow }}>
      {children}
    </SocketContext.Provider>
  );
};

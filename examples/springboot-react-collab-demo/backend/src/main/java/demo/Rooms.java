package demo;

import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.servlet.http.*;
import org.springframework.http.HttpStatus;
import org.springframework.http.server.*;
import org.springframework.stereotype.Component;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.web.socket.*;
import org.springframework.web.socket.config.annotation.*;
import org.springframework.web.socket.handler.TextWebSocketHandler;
import org.springframework.web.socket.server.HandshakeInterceptor;

import java.io.IOException;
import java.util.*;
import java.util.concurrent.ConcurrentHashMap;

@Component
@EnableWebSocket
class Rooms extends TextWebSocketHandler implements WebSocketConfigurer, HandshakeInterceptor, HttpSessionListener {
    private final Documents documents;
    private final ObjectMapper json;
    private final Map<UUID, Set<WebSocketSession>> rooms = new ConcurrentHashMap<>();

    Rooms(Documents documents, ObjectMapper json) {
        this.documents = documents;
        this.json = json;
    }

    @Override
    public void registerWebSocketHandlers(WebSocketHandlerRegistry registry) {
        // Spring's default origin check also applies through the same-origin Vite proxy.
        registry.addHandler(this, "/ws/documents/*").addInterceptors(this);
    }

    @Override
    public boolean beforeHandshake(ServerHttpRequest request, ServerHttpResponse response,
                                   WebSocketHandler handler, Map<String, Object> attributes) {
        var session = ((ServletServerHttpRequest) request).getServletRequest().getSession(false);
        try {
            Application.requireUser(session);
            var path = request.getURI().getPath();
            UUID id = UUID.fromString(path.substring(path.lastIndexOf('/') + 1));
            documents.get(id);
            attributes.put("document", id);
            attributes.put("session", session);
            return true;
        } catch (ResponseStatusException ex) {
            response.setStatusCode(ex.getStatusCode());
        } catch (IllegalArgumentException ex) {
            response.setStatusCode(HttpStatus.BAD_REQUEST);
        }
        return false;
    }

    @Override
    public void afterHandshake(ServerHttpRequest request, ServerHttpResponse response,
                               WebSocketHandler handler, Exception error) {}

    private UUID document(WebSocketSession socket) {
        return (UUID) socket.getAttributes().get("document");
    }

    private void send(WebSocketSession socket, Object payload) throws IOException {
        socket.sendMessage(new TextMessage(json.writeValueAsString(payload)));
    }

    @Override
    public void afterConnectionEstablished(WebSocketSession socket) throws IOException {
        socket.setTextMessageSizeLimit(2 * 1024 * 1024);
        UUID id = document(socket);
        var room = rooms.computeIfAbsent(id, key -> ConcurrentHashMap.newKeySet());
        // Holding the same room lock for replay and append prevents a gap between them.
        synchronized (room) {
            for (var update : documents.history(id)) {
                send(socket, Map.of("type", "update", "id", update.id(), "data", update.data()));
            }
            room.add(socket);
            send(socket, Map.of("type", "ready"));
            broadcast(room, socket, Map.of("type", "presence-request"));
        }
    }

    record Frame(String type, UUID id, byte[] data, String title, Long client) {}

    @Override
    protected void handleTextMessage(WebSocketSession socket, TextMessage message) throws IOException {
        UUID id = document(socket);
        var room = rooms.get(id);
        var frame = json.readValue(message.getPayload(), Frame.class);
        synchronized (room) {
            if (!room.contains(socket)) return;
            switch (frame.type()) {
                case "update" -> {
                    var update = new Documents.Update(Objects.requireNonNull(frame.id()), Objects.requireNonNull(frame.data()));
                    if (documents.append(id, update)) broadcast(room, socket, frame);
                    send(socket, Map.of("type", "ack", "id", frame.id()));
                }
                case "preview" -> {
                    if (frame.title() != null && frame.title().length() <= 256)
                        documents.preview(id, frame.id(), frame.title());
                }
                case "presence" -> {
                    socket.getAttributes().put("client", frame.client());
                    broadcast(room, socket, frame);
                }
                default -> socket.close(CloseStatus.BAD_DATA);
            }
        }
    }

    private void broadcast(Set<WebSocketSession> room, WebSocketSession sender, Object frame) {
        for (var peer : room) {
            if (peer == sender || !peer.isOpen()) continue;
            try {
                send(peer, frame);
            } catch (IOException | IllegalStateException error) {
                close(peer, CloseStatus.SERVER_ERROR);
            }
        }
    }

    private void close(WebSocketSession socket, CloseStatus status) {
        try {
            socket.close(status);
        } catch (IOException ignored) {
            // The transport has already gone away.
        }
    }

    @Override
    public void afterConnectionClosed(WebSocketSession socket, CloseStatus status) {
        var room = rooms.get(document(socket));
        synchronized (room) {
            room.remove(socket);
            var client = socket.getAttributes().get("client");
            if (client != null) broadcast(room, socket, Map.of("type", "left", "id", client));
        }
    }

    @Override
    public void sessionDestroyed(HttpSessionEvent event) {
        for (var room : rooms.values()) {
            for (var socket : room) {
                var session = (HttpSession) socket.getAttributes().get("session");
                if (session.getId().equals(event.getSession().getId())) close(socket, CloseStatus.POLICY_VIOLATION);
            }
        }
    }
}

package demo;

import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.*;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

@Service
class Documents {
    record Document(UUID id, String title, Instant updatedAt) {}
    record Update(UUID id, byte[] data) {}

    private final JdbcTemplate db;
    private final RowMapper<Document> row = (rs, i) -> new Document(
            rs.getObject("id", UUID.class), rs.getString("title"), rs.getTimestamp("updated_at").toInstant());

    Documents(JdbcTemplate db) {
        this.db = db;
    }

    Document create() {
        UUID id = UUID.randomUUID();
        db.update("INSERT INTO documents(id) VALUES (?)", id);
        return get(id);
    }

    List<Document> list() {
        return db.query("SELECT * FROM documents ORDER BY updated_at DESC", row);
    }

    Document get(UUID id) {
        return db.query("SELECT * FROM documents WHERE id=?", row, id).stream().findFirst()
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND));
    }

    List<Update> history(UUID id) {
        return db.query("SELECT update_id, payload FROM updates WHERE document_id=? ORDER BY seq",
                (rs, i) -> new Update(rs.getObject(1, UUID.class), rs.getBytes(2)), id);
    }

    @Transactional
    public boolean append(UUID id, Update update) {
        // A reconnect can resend an update whose acknowledgement was lost.
        if (db.queryForObject("SELECT EXISTS(SELECT 1 FROM updates WHERE document_id=? AND update_id=?)",
                Boolean.class, id, update.id())) return false;
        db.update("INSERT INTO updates(document_id, update_id, payload) VALUES (?, ?, ?)",
                id, update.id(), update.data());
        db.update("UPDATE documents SET updated_at=CURRENT_TIMESTAMP WHERE id=?", id);
        return true;
    }

    void preview(UUID id, UUID version, String title) {
        // Only accept a preview derived from the latest committed update.
        db.update("""
                UPDATE documents SET title=? WHERE id=? AND ?=(
                  SELECT update_id FROM updates WHERE document_id=? ORDER BY seq DESC LIMIT 1)
                """, title, id, version, id);
    }
}

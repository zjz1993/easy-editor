package demo;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpSession;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.UUID;

@SpringBootApplication
@RestController
@RequestMapping("/api")
public class Application {
    public static void main(String[] args) {
        SpringApplication.run(Application.class, args);
    }

    private final JdbcTemplate db;
    private final Documents documents;
    private final BCryptPasswordEncoder passwords = new BCryptPasswordEncoder();

    Application(JdbcTemplate db, Documents documents) {
        this.db = db;
        this.documents = documents;
    }

    record Credentials(String username, String password) {}
    record User(String username) {}

    static User requireUser(HttpSession session) {
        if (session != null && session.getAttribute("user") instanceof User user) return user;
        throw new ResponseStatusException(HttpStatus.UNAUTHORIZED);
    }

    @PostMapping(value = "/auth/{action:register|login}", consumes = "application/json")
    User authenticate(@PathVariable String action, @RequestBody Credentials input, HttpServletRequest request) {
        String name = input.username() == null ? "" : input.username().strip();
        String password = input.password();
        if (name.length() < 2 || name.length() > 24 || password == null || password.isBlank()
                || password.length() < 8 || password.getBytes(StandardCharsets.UTF_8).length > 72) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
        }
        if (action.equals("register")) {
            try {
                db.update("INSERT INTO accounts VALUES (?, ?)", name, passwords.encode(password));
            } catch (DuplicateKeyException e) {
                throw new ResponseStatusException(HttpStatus.CONFLICT);
            }
        } else {
            var hashes = db.queryForList("SELECT password_hash FROM accounts WHERE username=?", String.class, name);
            if (hashes.isEmpty() || !passwords.matches(password, hashes.getFirst())) {
                throw new ResponseStatusException(HttpStatus.UNAUTHORIZED);
            }
        }
        var previous = request.getSession(false);
        if (previous != null) previous.invalidate();
        var user = new User(name);
        request.getSession().setAttribute("user", user);
        return user;
    }

    @GetMapping("/me")
    ResponseEntity<User> me(HttpServletRequest request) {
        var session = request.getSession(false);
        if (session == null) return ResponseEntity.noContent().build();
        return ResponseEntity.ok(requireUser(session));
    }

    @PostMapping(value = "/auth/logout", consumes = "application/json")
    void logout(HttpServletRequest request) {
        var session = request.getSession(false);
        if (session != null) session.invalidate();
    }

    @GetMapping("/documents")
    List<Documents.Document> list(HttpServletRequest request) {
        requireUser(request.getSession(false));
        return documents.list();
    }

    @PostMapping(value = "/documents", consumes = "application/json")
    Documents.Document create(HttpServletRequest request) {
        requireUser(request.getSession(false));
        return documents.create();
    }

    @GetMapping("/documents/{id}")
    Documents.Document open(@PathVariable UUID id, HttpServletRequest request) {
        requireUser(request.getSession(false));
        return documents.get(id);
    }
}

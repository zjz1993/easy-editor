package demo;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.mock.web.MockHttpSession;
import org.springframework.test.web.servlet.MockMvc;

import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest(properties = "spring.datasource.url=jdbc:h2:mem:test")
@AutoConfigureMockMvc
class ApplicationTest {
    @Autowired MockMvc api;
    @Autowired Documents documents;

    @Test
    void sharedDocumentsRequireLogin() throws Exception {
        String credentials = """
                {"username":"ada","password":"example-password"}
                """;
        api.perform(get("/api/documents")).andExpect(status().isUnauthorized());
        api.perform(post("/api/documents").contentType("application/json")).andExpect(status().isUnauthorized());
        var session = (MockHttpSession) api.perform(post("/api/auth/register")
                        .contentType("application/json").content(credentials))
                .andExpect(status().isOk()).andExpect(jsonPath("$.username").value("ada"))
                .andReturn().getRequest().getSession();
        api.perform(post("/api/auth/register").contentType("application/json").content(credentials))
                .andExpect(status().isConflict());
        api.perform(post("/api/documents").session(session).contentType("application/json"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.id").isNotEmpty());
        api.perform(get("/api/documents/" + UUID.randomUUID()).session(session)).andExpect(status().isNotFound());
        api.perform(post("/api/auth/logout").session(session).contentType("application/json")).andExpect(status().isOk());
        assertThat(session.isInvalid()).isTrue();
        api.perform(post("/api/auth/login").contentType("application/json").content(credentials.replace("example", "incorrect")))
                .andExpect(status().isUnauthorized());
        api.perform(post("/api/auth/login").contentType("application/json").content(credentials))
                .andExpect(status().isOk());
    }

    @Test
    void replayIsOrderedAndRetriesAreIdempotent() {
        var doc = documents.create();
        var first = new Documents.Update(UUID.randomUUID(), new byte[]{1});
        var second = new Documents.Update(UUID.randomUUID(), new byte[]{2});
        assertThat(documents.append(doc.id(), first)).isTrue();
        assertThat(documents.append(doc.id(), second)).isTrue();
        assertThat(documents.append(doc.id(), first)).isFalse();
        assertThat(documents.history(doc.id())).extracting(Documents.Update::id).containsExactly(first.id(), second.id());
        documents.preview(doc.id(), second.id(), "latest");
        documents.preview(doc.id(), first.id(), "stale");
        assertThat(documents.get(doc.id()).title()).isEqualTo("latest");
    }
}

package com.denotes.api;

import com.mongodb.client.MongoClient;
import com.mongodb.client.MongoDatabase;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.bean.override.mockito.MockitoBean;

/** Boots the app with dummy config and a mocked Mongo; no network, Docker or real database. */
@SpringBootTest(properties = {
        "app.mongodb-uri=" + TestTokens.MONGO_URI,
        "app.java-api-secret=" + TestTokens.SECRET,
        "app.java-api-secret-previous=" + TestTokens.PREVIOUS_SECRET,
})
@AutoConfigureMockMvc
public abstract class ApiTestBase {
    @MockitoBean protected MongoClient mongoClient;
    @MockitoBean protected MongoDatabase mongoDatabase;
}

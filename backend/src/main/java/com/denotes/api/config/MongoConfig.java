package com.denotes.api.config;

import com.mongodb.ConnectionString;
import com.mongodb.MongoClientSettings;
import com.mongodb.client.MongoClient;
import com.mongodb.client.MongoClients;
import com.mongodb.client.MongoDatabase;
import org.bson.Document;
import org.springframework.boot.actuate.health.Health;
import org.springframework.boot.actuate.health.HealthIndicator;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

@Configuration
public class MongoConfig {

    @Bean(destroyMethod = "close")
    public MongoClient mongoClient(AppProperties props) {
        ConnectionString cs = MongoUriValidator.validate(props.getMongodbUri());
        return MongoClients.create(MongoClientSettings.builder().applyConnectionString(cs).build());
    }

    @Bean
    public MongoDatabase mongoDatabase(MongoClient client, AppProperties props) {
        // Database comes from the URI (validated non-blank), never the driver's "test" default.
        return client.getDatabase(new ConnectionString(props.getMongodbUri()).getDatabase());
    }

    /** Readiness only: liveness never touches Mongo. Reports status without details. */
    @Bean
    public HealthIndicator mongoHealthIndicator(MongoDatabase db) {
        return () -> {
            try {
                db.runCommand(new Document("ping", 1));
                return Health.up().build();
            } catch (RuntimeException e) {
                return Health.down().build();
            }
        };
    }
}

package com.denotes.api;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.boot.autoconfigure.mongo.MongoAutoConfiguration;
import org.springframework.boot.context.properties.ConfigurationPropertiesScan;

// MongoAutoConfiguration is excluded: MongoConfig builds the client with strict URI validation.
@SpringBootApplication(exclude = MongoAutoConfiguration.class)
@ConfigurationPropertiesScan
public class DenotesApiApplication {
    public static void main(String[] args) {
        SpringApplication.run(DenotesApiApplication.class, args);
    }
}

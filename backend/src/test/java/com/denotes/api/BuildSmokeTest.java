package com.denotes.api;

import static org.junit.jupiter.api.Assertions.assertNotNull;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.ApplicationContext;

class BuildSmokeTest extends ApiTestBase {
    @Autowired ApplicationContext ctx;

    @Test
    void contextLoads() {
        assertNotNull(ctx.getBean(com.denotes.api.topics.TopicController.class));
    }
}

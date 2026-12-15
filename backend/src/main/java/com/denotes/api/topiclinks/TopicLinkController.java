package com.denotes.api.topiclinks;

import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/v1/topic-links")
public class TopicLinkController {

    private final TopicLinkService service;

    public TopicLinkController(TopicLinkService service) {
        this.service = service;
    }

    @PostMapping
    public ResponseEntity<Void> link(@AuthenticationPrincipal Jwt jwt, @RequestBody TopicLinkRequest req) {
        service.link(jwt.getSubject(), req);
        return ResponseEntity.noContent().build();
    }

    @DeleteMapping("/{topicId}/{linkedTopicId}")
    public ResponseEntity<Void> unlink(@AuthenticationPrincipal Jwt jwt, @PathVariable String topicId,
                                       @PathVariable String linkedTopicId) {
        service.unlink(jwt.getSubject(), topicId, linkedTopicId);
        return ResponseEntity.noContent().build();
    }
}

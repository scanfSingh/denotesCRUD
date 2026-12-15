package com.denotes.api.tasks;

import java.util.List;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/v1/tasks")
public class TaskController {

    private final TaskService service;

    public TaskController(TaskService service) {
        this.service = service;
    }

    @PostMapping
    public ResponseEntity<TaskWriteResponse> create(@AuthenticationPrincipal Jwt jwt, @RequestBody TaskRequest req) {
        return ResponseEntity.status(HttpStatus.CREATED).body(service.create(jwt.getSubject(), req));
    }

    @GetMapping
    public List<TaskDto> list(@AuthenticationPrincipal Jwt jwt) {
        return service.list(jwt.getSubject());
    }

    @PutMapping("/{id}")
    public TaskWriteResponse update(@AuthenticationPrincipal Jwt jwt, @PathVariable String id,
                                    @RequestBody TaskRequest req) {
        return service.update(jwt.getSubject(), id, req);
    }

    @PutMapping("/{id}/completed")
    public ResponseEntity<Void> setCompleted(@AuthenticationPrincipal Jwt jwt, @PathVariable String id,
                                             @RequestBody TaskRequest req) {
        service.setCompleted(jwt.getSubject(), id, req);
        return ResponseEntity.noContent().build();
    }

    @DeleteMapping("/{id}")
    public ResponseEntity<Void> delete(@AuthenticationPrincipal Jwt jwt, @PathVariable String id) {
        service.delete(jwt.getSubject(), id);
        return ResponseEntity.noContent().build();
    }
}

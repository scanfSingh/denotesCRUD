package com.denotes.api.dailypractice;

import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/v1/daily-practice/days")
public class DailyPracticeController {

    private final DailyPracticeService service;

    public DailyPracticeController(DailyPracticeService service) {
        this.service = service;
    }

    @PostMapping("/{day}/open")
    public DayResponse open(@AuthenticationPrincipal Jwt jwt, @PathVariable String day) {
        return service.open(jwt.getSubject(), day);
    }

    @GetMapping("/{day}")
    public DayResponse get(@AuthenticationPrincipal Jwt jwt, @PathVariable String day) {
        return service.get(jwt.getSubject(), day);
    }

    @PostMapping("/{day}/complete")
    public DayResponse complete(@AuthenticationPrincipal Jwt jwt, @PathVariable String day,
                                @RequestBody CompleteRequest req) {
        return service.complete(jwt.getSubject(), day, req);
    }
}

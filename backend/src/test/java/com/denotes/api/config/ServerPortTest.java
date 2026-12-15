package com.denotes.api.config;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.junit.jupiter.api.Test;
import org.springframework.boot.env.YamlPropertySourceLoader;
import org.springframework.core.env.MapPropertySource;
import org.springframework.core.env.MutablePropertySources;
import org.springframework.core.env.PropertySource;
import org.springframework.core.env.PropertySourcesPropertyResolver;
import org.springframework.core.io.FileSystemResource;

class ServerPortTest {
    private static final Path DOCKERFILE = Path.of("Dockerfile");

    private String port(Map<String, Object> env) throws IOException {
        List<PropertySource<?>> yaml = new YamlPropertySourceLoader()
                .load("application", new FileSystemResource("src/main/resources/application.yml"));
        MutablePropertySources sources = new MutablePropertySources();
        sources.addLast(new MapPropertySource("env", new HashMap<>(env)));
        yaml.forEach(sources::addLast);
        return new PropertySourcesPropertyResolver(sources).getProperty("server.port");
    }

    @Test
    void portWins() throws IOException {
        assertEquals("10000", port(Map.of("PORT", "10000", "SERVER_PORT", "9090")));
    }

    @Test
    void serverPortFallback() throws IOException {
        assertEquals("9090", port(Map.of("SERVER_PORT", "9090")));
    }

    @Test
    void defaultsTo8080() throws IOException {
        assertEquals("8080", port(Map.of()));
    }

    @Test
    void dockerfileSuitsRender() throws IOException {
        String d = Files.readString(DOCKERFILE);
        assertFalse(d.lines().anyMatch(l -> l.trim().startsWith("ENV SERVER_PORT")));
        assertTrue(d.contains("EXPOSE 8080"));
        assertTrue(d.contains("USER app"));
        Matcher m = Pattern.compile("-XX:MaxRAMPercentage=(\\d+)").matcher(d);
        assertTrue(m.find());
        assertTrue(Integer.parseInt(m.group(1)) <= 65);
    }
}

package com.denotes.api.security;

import com.denotes.api.config.AppProperties;
import com.denotes.api.logging.RequestLogFilter;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.ArrayList;
import java.util.List;
import java.util.regex.Pattern;
import javax.crypto.SecretKey;
import javax.crypto.spec.SecretKeySpec;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpStatus;
import org.springframework.security.config.Customizer;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.annotation.web.configurers.AbstractHttpConfigurer;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.oauth2.core.OAuth2Error;
import org.springframework.security.oauth2.core.OAuth2TokenValidator;
import org.springframework.security.oauth2.core.OAuth2TokenValidatorResult;
import org.springframework.security.oauth2.jose.jws.MacAlgorithm;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.security.oauth2.jwt.JwtException;
import org.springframework.security.oauth2.jwt.JwtIssuerValidator;
import org.springframework.security.oauth2.jwt.JwtTimestampValidator;
import org.springframework.security.oauth2.jwt.JwtValidators;
import org.springframework.security.oauth2.jwt.NimbusJwtDecoder;
import org.springframework.security.oauth2.server.resource.web.authentication.BearerTokenAuthenticationFilter;
import org.springframework.security.web.AuthenticationEntryPoint;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.web.filter.OncePerRequestFilter;

@Configuration
public class SecurityConfig {

    private static final Pattern OBJECT_ID = Pattern.compile("^[0-9a-fA-F]{24}$");
    private static final Duration CLOCK_SKEW = Duration.ofSeconds(5);

    /** The filter runs inside the security chain only (it needs the auth context), not as a servlet filter. */
    @Bean
    public org.springframework.boot.web.servlet.FilterRegistrationBean<RequestLogFilter> requestLogRegistration(
            RequestLogFilter filter) {
        var reg = new org.springframework.boot.web.servlet.FilterRegistrationBean<>(filter);
        reg.setEnabled(false);
        return reg;
    }

    /** 401 with an empty Bearer challenge and no body or error detail. */
    @Bean
    public AuthenticationEntryPoint unauthorizedEntryPoint() {
        return (request, response, ex) -> {
            response.setStatus(HttpStatus.UNAUTHORIZED.value());
            response.setHeader("WWW-Authenticate", "Bearer");
        };
    }

    @Bean
    public SecurityFilterChain filterChain(HttpSecurity http, JwtDecoder decoder,
                                           AuthenticationEntryPoint entryPoint,
                                           RequestLogFilter requestLogFilter) throws Exception {
        http
            .csrf(AbstractHttpConfigurer::disable)
            .cors(AbstractHttpConfigurer::disable)
            .formLogin(AbstractHttpConfigurer::disable)
            .httpBasic(AbstractHttpConfigurer::disable)
            .logout(AbstractHttpConfigurer::disable)
            .sessionManagement(s -> s.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
            .authorizeHttpRequests(a -> a
                .requestMatchers("/actuator/health", "/actuator/health/**").permitAll()
                .anyRequest().authenticated())
            .exceptionHandling(e -> e.authenticationEntryPoint(entryPoint))
            .oauth2ResourceServer(o -> o
                .jwt(j -> j.decoder(decoder))
                .authenticationEntryPoint(entryPoint))
            .addFilterAfter(new AuthContextCaptureFilter(), BearerTokenAuthenticationFilter.class)
            .addFilterBefore(requestLogFilter, org.springframework.security.web.context.SecurityContextHolderFilter.class);
        return http.build();
    }

    /** HS256-only decoder; tries the current secret, then the optional previous one (rotation). */
    @Bean
    public JwtDecoder jwtDecoder(AppProperties props) {
        OAuth2TokenValidator<Jwt> validator = JwtValidators.createDefaultWithValidators(List.of(
                new JwtTimestampValidator(CLOCK_SKEW),
                new JwtIssuerValidator(props.getIssuer()),
                requiredClaims(props.getAudience())));
        List<NimbusJwtDecoder> decoders = new ArrayList<>();
        decoders.add(build(props.getJavaApiSecret(), validator));
        String prev = props.getJavaApiSecretPrevious();
        if (prev != null && !prev.isEmpty()) {
            decoders.add(build(prev, validator));
        }
        return token -> {
            JwtException first = null;
            for (NimbusJwtDecoder d : decoders) {
                try {
                    return d.decode(token);
                } catch (JwtException e) {
                    if (first == null) first = e;
                }
            }
            throw first;
        };
    }

    private static NimbusJwtDecoder build(String secret, OAuth2TokenValidator<Jwt> validator) {
        SecretKey key = new SecretKeySpec(secret.getBytes(StandardCharsets.UTF_8), "HmacSHA256");
        NimbusJwtDecoder d = NimbusJwtDecoder.withSecretKey(key).macAlgorithm(MacAlgorithm.HS256).build();
        d.setJwtValidator(validator);
        return d;
    }

    /** exp required; aud must contain the expected audience; sub must be a 24-hex ObjectId. */
    static OAuth2TokenValidator<Jwt> requiredClaims(String audience) {
        return jwt -> {
            OAuth2Error err = new OAuth2Error("invalid_token", "invalid token", null);
            if (jwt.getExpiresAt() == null
                    || jwt.getAudience() == null || !jwt.getAudience().contains(audience)
                    || jwt.getSubject() == null || !OBJECT_ID.matcher(jwt.getSubject()).matches()) {
                return OAuth2TokenValidatorResult.failure(err);
            }
            return OAuth2TokenValidatorResult.success();
        };
    }

    /** Hands the authenticated user id and jti to the request log filter via request attributes. */
    static final class AuthContextCaptureFilter extends OncePerRequestFilter {
        @Override
        protected void doFilterInternal(HttpServletRequest req, HttpServletResponse res, FilterChain chain)
                throws ServletException, IOException {
            Authentication a = SecurityContextHolder.getContext().getAuthentication();
            if (a != null && a.getPrincipal() instanceof Jwt jwt) {
                req.setAttribute(RequestLogFilter.ATTR_USER_ID, jwt.getSubject());
                req.setAttribute(RequestLogFilter.ATTR_JTI, jwt.getId());
            }
            chain.doFilter(req, res);
        }
    }
}

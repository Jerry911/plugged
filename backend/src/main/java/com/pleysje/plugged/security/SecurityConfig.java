// Copyright 2026 Pleysier Jeroen
// SPDX-License-Identifier: AGPL-3.0-only
package com.pleysje.plugged.security;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnWebApplication;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.annotation.web.configurers.AbstractHttpConfigurer;
import org.springframework.security.core.userdetails.User;
import org.springframework.security.core.userdetails.UserDetailsService;
import org.springframework.security.core.userdetails.UsernameNotFoundException;
import org.springframework.security.crypto.factory.PasswordEncoderFactories;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.authentication.HttpStatusEntryPoint;
import org.springframework.security.web.context.HttpSessionSecurityContextRepository;
import org.springframework.security.web.context.SecurityContextHolderFilter;
import org.springframework.security.web.context.SecurityContextRepository;
import org.springframework.security.web.header.writers.ReferrerPolicyHeaderWriter;
import org.springframework.security.web.csrf.CsrfFilter;
import com.pleysje.plugged.logging.UserMdcFilter;
import com.pleysje.plugged.repository.UserRepository;

/**
 * Who may call what. The page itself (index.html, scripts, styles) is public: it shows the first-start, sign-in and registration screens.
 * The API needs a signed-in, approved user, except
 * <ul>
 *   <li>/api/auth/** : status, first start, registration, sign in and out</li>
 *   <li>/api/info : the donate link and contact address of the Info page</li>
 *   <li>GET /api/public/** : what the page of a QR code on a circuit board needs (PublicController): anybody who scans it sees the newest
 *       saved version of that project, without an account</li>
 *   <li>POST /api/public/sign/{token} : a client signs the offerte of the link he got (PublicSignController)</li>
 * </ul>
 * /api/admin/** is for administrators only. Which projects a user may see and change is decided by ProjectService. The session is a cookie (JSESSIONID); requests that change something carry the CSRF token of
 * the XSRF-TOKEN cookie in the X-XSRF-TOKEN header (see frontend/src/api/http.js). Without a session the API answers 401, not a redirect.
 * <p>
 * Every answer carries a Content-Security-Policy (plugged.content-security-policy, env var PLUGGED_CSP, default {@link #DEFAULT_CSP}; empty = none), a Referrer-Policy and
 * the defaults of Spring Security (no framing, no sniffing; HSTS on HTTPS requests). Behind a reverse proxy that terminates HTTPS,
 * server.forward-headers-strategy makes the requests count as HTTPS, so the cookies get the Secure flag (application.properties).
 */
@Configuration
public class SecurityConfig {
    public static final String ROLE_USER = "USER";
    public static final String ROLE_ADMIN = "ADMIN";
    /** The Content-Security-Policy when plugged.content-security-policy is not set: only the own scripts, styles, images and API. */
    public static final String DEFAULT_CSP = "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; "
            + "font-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'";

    /**
     * The policy of one file: the worker that reads CAD drawings (frontend/src/features/situation/cad.worker.js, LibreDWG as WebAssembly). A
     * worker follows the policy of its own answer, so the page itself keeps its strict one. LibreDWG needs WebAssembly, and makes the functions
     * that call it from strings of its own when it starts ('unsafe-eval' allows both); nothing of the drawing ends up in them. The worker has
     * no page and can only fetch from Plugged itself.
     */
    public static final String CAD_WORKER_CSP = "default-src 'none'; script-src 'self' 'unsafe-eval'; connect-src 'self'";
    public static final String CAD_WORKER = "/assets/cad.worker-*.js";

    /**
     * The AI link (com.pleysje.plugged.ai): the MCP endpoint, the token and registration endpoints of OAuth and the metadata. No session,
     * no cookie, no CSRF token: an assistant proves itself with its key (McpController) or with its code and PKCE verifier (AiAuthController).
     */
    @Bean
    @org.springframework.core.annotation.Order(1)
    @ConditionalOnWebApplication(type = ConditionalOnWebApplication.Type.SERVLET)
    public SecurityFilterChain aiFilterChain(HttpSecurity http) throws Exception {
        http.securityMatcher("/mcp", "/oauth/token", "/oauth/register", "/.well-known/**")
                .authorizeHttpRequests(requests -> requests.anyRequest().permitAll())
                .csrf(AbstractHttpConfigurer::disable)
                .sessionManagement(sessions -> sessions.sessionCreationPolicy(org.springframework.security.config.http.SessionCreationPolicy.STATELESS))
                .requestCache(AbstractHttpConfigurer::disable)
                .securityContext(AbstractHttpConfigurer::disable)
                .anonymous(AbstractHttpConfigurer::disable)
                .formLogin(AbstractHttpConfigurer::disable)
                .httpBasic(AbstractHttpConfigurer::disable)
                .logout(AbstractHttpConfigurer::disable);
        return http.build();
    }

    @Bean
    @org.springframework.core.annotation.Order(0)
    @ConditionalOnWebApplication(type = ConditionalOnWebApplication.Type.SERVLET)
    public SecurityFilterChain cadWorkerFilterChain(HttpSecurity http) throws Exception {
        http.securityMatcher(CAD_WORKER)
                .headers(headers -> headers.contentSecurityPolicy(csp -> csp.policyDirectives(CAD_WORKER_CSP)))
                .authorizeHttpRequests(requests -> requests.anyRequest().permitAll())
                .csrf(AbstractHttpConfigurer::disable)
                .sessionManagement(sessions -> sessions.sessionCreationPolicy(org.springframework.security.config.http.SessionCreationPolicy.STATELESS))
                .requestCache(AbstractHttpConfigurer::disable)
                .formLogin(AbstractHttpConfigurer::disable)
                .httpBasic(AbstractHttpConfigurer::disable)
                .logout(AbstractHttpConfigurer::disable);
        return http.build();
    }

    /** Only in a web application (not in a run with spring.main.web-application-type=none, which has no HttpSecurity). */
    @Bean
    @org.springframework.core.annotation.Order(2)
    @ConditionalOnWebApplication(type = ConditionalOnWebApplication.Type.SERVLET)
    public SecurityFilterChain securityFilterChain(HttpSecurity http, UserService userService, SecurityContextRepository contexts,
                                                   @Value("${plugged.content-security-policy:" + DEFAULT_CSP + "}") String contentSecurityPolicy) throws Exception {
        http.headers(headers -> {
                    headers.referrerPolicy(referrer -> referrer.policy(ReferrerPolicyHeaderWriter.ReferrerPolicy.SAME_ORIGIN));
                    if (!contentSecurityPolicy.isBlank()) headers.contentSecurityPolicy(csp -> csp.policyDirectives(contentSecurityPolicy.trim()));
                })
                .authorizeHttpRequests(requests -> requests
                        .requestMatchers("/api/auth/**", "/api/info").permitAll()
                        .requestMatchers(HttpMethod.GET, "/api/public/**").permitAll()
                        .requestMatchers(HttpMethod.POST, "/api/public/sign/*").permitAll()
                        .requestMatchers("/api/admin/**").hasRole(ROLE_ADMIN)
                        .requestMatchers("/api/**").authenticated()
                        .anyRequest().permitAll())
                .csrf(csrf -> csrf.spa()
                        // a second start of the desktop program: no browser, it proves itself with the secret of its instance file
                        .ignoringRequestMatchers("/desktop/show"))
                .securityContext(context -> context.securityContextRepository(contexts))
                .exceptionHandling(exceptions -> exceptions.authenticationEntryPoint(new HttpStatusEntryPoint(HttpStatus.UNAUTHORIZED)))
                .addFilterAfter(new ActiveUserFilter(userService, contexts), SecurityContextHolderFilter.class)
                // after ActiveUserFilter: a removed account is anonymous by then
                .addFilterAfter(new UserMdcFilter(), ActiveUserFilter.class)
                .addFilterAfter(new CsrfCookieFilter(), CsrfFilter.class)
                .formLogin(AbstractHttpConfigurer::disable)
                .httpBasic(AbstractHttpConfigurer::disable)
                .logout(AbstractHttpConfigurer::disable); // POST /api/auth/logout (AuthController)
        return http.build();
    }

    /** The signed-in user lives in the HTTP session. */
    @Bean
    public SecurityContextRepository securityContextRepository() {
        return new HttpSessionSecurityContextRepository();
    }

    /** bcrypt (stored as {bcrypt}..., so the algorithm can change later without invalidating the stored passwords). */
    @Bean
    public PasswordEncoder passwordEncoder() {
        return PasswordEncoderFactories.createDelegatingPasswordEncoder();
    }

    /**
     * The accounts as Spring Security sees them (an unapproved account is disabled). Signing in goes through {@link UserService#authenticate};
     * this bean also keeps Spring Boot from creating its default user with a generated password.
     */
    @Bean
    public UserDetailsService userDetailsService(UserRepository users) {
        return email -> users.findByEmail(UserService.normalizeEmail(email))
                .map(user -> User.withUsername(user.getEmail()).password(user.getPasswordHash()).disabled(!user.isApproved())
                        .roles(user.isAdmin() ? new String[] {ROLE_USER, ROLE_ADMIN} : new String[] {ROLE_USER}).build())
                .orElseThrow(() -> new UsernameNotFoundException(email));
    }
}

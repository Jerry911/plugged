// Copyright 2026 Pleysier Jeroen
// SPDX-License-Identifier: AGPL-3.0-only
package com.pleysje.plugged.business;

import com.pleysje.plugged.logging.ApiLog;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;

/**
 * The page of the link a client gets to sign an offerte (/?sign=token), without an account (SecurityConfig):
 * GET /api/public/sign/{token}: the offerte and whether it is signed (404 unknown, 410 expired); POST /api/public/sign/{token}
 * {name, signature}: signs it (409 when it is signed already).
 */
@RestController
public class PublicSignController {
    private static final Logger log = LoggerFactory.getLogger(PublicSignController.class);
    private final BusinessService service;

    public PublicSignController(BusinessService service) {
        this.service = service;
    }

    @GetMapping("/api/public/sign/{token}")
    public ResponseEntity<BusinessService.PublicSignRequest> get(@PathVariable String token) {
        return ApiLog.run(log, "GET /api/public/sign/{token}", "", () -> ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(service.publicSignRequest(token)));
    }

    @PostMapping("/api/public/sign/{token}")
    public BusinessService.PublicSignRequest sign(@PathVariable String token, @RequestBody BusinessService.Signing signing) {
        return ApiLog.run(log, "POST /api/public/sign/{token}", "", () -> service.sign(token, signing));
    }
}
